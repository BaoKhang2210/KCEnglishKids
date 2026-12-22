const AZURE_TIMEOUT_MS = 8000;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2MB

function mapWordStatus(score, errorType) {
  if (errorType === 'Omission' || errorType === 'Mispronunciation' && score < 50) {
    return 'needs_work';
  }
  if (score >= 75 && errorType === 'None') return 'good';
  if (score >= 50) return 'fair';
  return 'needs_work';
}

function mapFeedback(overallScore) {
  if (overallScore >= 75) return { stars: 3, feedbackLevel: 'great' };
  if (overallScore >= 50) return { stars: 2, feedbackLevel: 'good' };
  return { stars: 1, feedbackLevel: 'try_again' };
}

function normalizeAzureResult(azureJson, referenceText) {
  const best = Array.isArray(azureJson?.NBest) ? azureJson.NBest[0] : null;
  if (!best) {
    return {
      referenceText,
      recognizedText: azureJson?.DisplayText || '',
      overallScore: 0,
      stars: 1,
      feedbackLevel: 'try_again',
      scores: { accuracy: 0, fluency: 0, completeness: 0 },
      words: []
    };
  }

  const pa = best.PronunciationAssessment || {};
  const accuracy = Math.round(Number(pa.AccuracyScore ?? 0));
  const fluency = Math.round(Number(pa.FluencyScore ?? 0));
  const completeness = Math.round(Number(pa.CompletenessScore ?? 0));
  const overallScore = Math.round(
    Number(pa.PronScore ?? (accuracy * 0.5 + fluency * 0.25 + completeness * 0.25))
  );
  const { stars, feedbackLevel } = mapFeedback(overallScore);

  const words = Array.isArray(best.Words)
    ? best.Words.map((item) => {
        const wPa = item.PronunciationAssessment || {};
        const score = Math.round(Number(wPa.AccuracyScore ?? 0));
        const errorType = wPa.ErrorType || 'None';
        return {
          word: item.Word || '',
          score,
          errorType,
          status: mapWordStatus(score, errorType)
        };
      })
    : [];

  return {
    referenceText,
    recognizedText: best.Display || azureJson?.DisplayText || '',
    overallScore,
    stars,
    feedbackLevel,
    scores: { accuracy, fluency, completeness },
    words
  };
}

async function assessPronunciation({ audioBase64, referenceText, language = 'en-US' }) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION || 'southeastasia';

  if (!key) {
    const err = new Error('Chưa cấu hình AZURE_SPEECH_KEY ở Backend.');
    err.statusCode = 503;
    throw err;
  }

  const cleanText = String(referenceText || '').trim();
  if (!cleanText) {
    const err = new Error('Thiếu câu mẫu (referenceText) để chấm điểm.');
    err.statusCode = 400;
    throw err;
  }

  const cleanBase64 = String(audioBase64 || '').replace(/^data:audio\/[^;]+;base64,/, '');
  const audioBuffer = Buffer.from(cleanBase64, 'base64');
  if (!audioBuffer.length) {
    const err = new Error('Dữ liệu audio trống.');
    err.statusCode = 400;
    throw err;
  }
  if (audioBuffer.length > MAX_AUDIO_BYTES) {
    const err = new Error('File ghi âm vượt quá giới hạn 2MB.');
    err.statusCode = 413;
    throw err;
  }

  const paConfig = {
    ReferenceText: cleanText,
    GradingSystem: 'HundredMark',
    Granularity: 'Word',
    Dimension: 'Comprehensive',
    EnableMiscue: true
  };
  const paHeader = Buffer.from(JSON.stringify(paConfig), 'utf8').toString('base64');
  const url = `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(language)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Pronunciation-Assessment': paHeader,
        Accept: 'application/json'
      },
      body: audioBuffer,
      signal: controller.signal
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const err = new Error(data?.Message || `Azure Speech trả về lỗi (${response.status}).`);
      err.statusCode = response.status >= 500 ? 502 : response.status;
      throw err;
    }

    return normalizeAzureResult(data, cleanText);
  } catch (error) {
    if (error.name === 'AbortError') {
      const err = new Error('Kết nối chấm điểm phát âm bị quá thời gian (timeout).');
      err.statusCode = 504;
      throw err;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  assessPronunciation,
  normalizeAzureResult
};
