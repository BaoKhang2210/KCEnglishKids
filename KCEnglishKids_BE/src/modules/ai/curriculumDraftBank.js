// ─── A. AI Curriculum Creator (Tự động sinh Giáo trình & Mẫu câu) ──────────────
const VOCAB_SLUG_ALIASES = {
  plane: 'airplane',
  airplane: 'airplane',
  car: 'car',
  bus: 'bus',
  train: 'train',
  bike: 'bike',
  bicycle: 'bike',
  boat: 'boat',
  ship: 'ship',
  truck: 'truck',
  dog: 'dog',
  cat: 'cat',
  duck: 'duck',
  cow: 'cow',
  pig: 'pig',
  bird: 'bird',
  bear: 'bear',
  lion: 'lion',
  tiger: 'tiger',
  monkey: 'monkey',
  apple: 'apple',
  banana: 'bananas',
  bananas: 'bananas',
  orange: 'orange',
  grape: 'grapes',
  grapes: 'grapes',
  milk: 'milk',
  bread: 'bread',
  cake: 'cake',
  egg: 'egg',
  water: 'water',
  mom: 'mother',
  mother: 'mother',
  dad: 'father',
  father: 'father',
  baby: 'baby',
  sister: 'sister',
  brother: 'brother',
  grandma: 'grandmother',
  grandpa: 'grandfather',
  red: 'red',
  blue: 'blue',
  yellow: 'yellow',
  green: 'green',
  pink: 'pink',
  black: 'black',
  ball: 'ball',
  doll: 'doll',
  kite: 'kite',
  robot: 'robot',
  block: 'blocks',
  blocks: 'blocks',
  balloon: 'balloon',
  eye: 'eyes',
  eyes: 'eyes',
  ear: 'ears',
  ears: 'ears',
  nose: 'nose',
  mouth: 'mouth',
  hand: 'hands',
  hands: 'hands',
  arm: 'arms',
  leg: 'legs',
  egg: 'eggs',
  strawberry: 'strawberries',
  sun: 'sun',
  rain: 'rainy',
  cloud: 'cloud',
  wind: 'windy',
  snow: 'snowy',
  star: 'star',
  hat: 'party_hat',
  shirt: 't_shirt',
  shoes: 'shoes',
  shoe: 'shoes',
  dress: 'dress',
  socks: 'socks',
  sock: 'socks',
  coat: 'coat',
  book: 'book',
  bag: 'backpack',
  pen: 'pen',
  pencil: 'pencil',
  desk: 'desk',
  chair: 'chair',
  teacher: 'teacher',
  run: 'run',
  jump: 'jump',
  clap: 'clap',
  dance: 'dance',
  sing: 'sing_songs',
  swim: 'swim'
};

let cachedManifestVocab = null;
function resolveVocabIllustrationUrl(englishWord = '') {
  const clean = String(englishWord || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!clean) return '/images/vocabulary/star-v1.svg';
  try {
    if (!cachedManifestVocab) {
      const fs = require('fs');
      const path = require('path');
      const manifestPath = path.resolve(__dirname, '../../../../client/public/images/manifest.json');
      if (fs.existsSync(manifestPath)) {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        cachedManifestVocab = raw.vocabulary || {};
      } else {
        cachedManifestVocab = {};
      }
    }
    const candidates = [clean, VOCAB_SLUG_ALIASES[clean], `${clean}s`, clean.replace(/s$/, '')].filter(Boolean);
    for (const key of candidates) {
      if (cachedManifestVocab[key]?.url) return cachedManifestVocab[key].url;
    }
  } catch {
    // ignore fs errors
  }
  const slug = VOCAB_SLUG_ALIASES[clean] || clean;
  const knownFiles = new Set(['car', 'bus', 'train', 'bike', 'boat', 'airplane', 'dog', 'cat', 'bird', 'bear', 'bee', 'apple', 'bananas', 'ball', 'balloon', 'blocks', 'book', 'baby', 'bed', 'blue', 'black', 'sun', 'tree', 'teacher', 'school', 'boy', 'girl', 'pen', 'pencil', 'truck', 'pig', 'watermelon', 'fruit', 'yummy', 'big', 'desk', 'strawberries']);
  if (knownFiles.has(slug)) return `/images/vocabulary/${slug}-v1.svg`;
  return '/images/vocabulary/book-v1.svg';
}

function buildFlashcardImagePrompt(english, vietnamese, topicLabel) {
  return `3D Pixar-style cute cartoon illustration of a friendly "${english}" (${vietnamese}) for topic "${topicLabel}", rounded soft shapes, vibrant cheerful preschool colors, isolated centered object on a clean pastel cream background, consistent KCEnglishKids flashcard style, high contrast, no text.`;
}

const PRESCHOOL_TOPIC_BANK = [
  {
    keywords: ['vehicle', 'transport', 'car', 'bus', 'giao thông', 'phương tiện', 'xe'],
    category: 'Vehicles',
    suggestedLessonTitle: 'Fun Vehicles',
    suggestedVietnameseTitle: 'Các phương tiện giao thông',
    vocabularies: [
      { english: 'Car', vietnamese: 'Ô tô', pronunciation: '/kɑːr/', wordType: 'noun', colorHint: 'red' },
      { english: 'Bus', vietnamese: 'Xe buýt', pronunciation: '/bʌs/', wordType: 'noun', colorHint: 'red' },
      { english: 'Train', vietnamese: 'Tàu hỏa', pronunciation: '/treɪn/', wordType: 'noun', colorHint: 'blue' },
      { english: 'Bike', vietnamese: 'Xe đạp', pronunciation: '/baɪk/', wordType: 'noun', colorHint: 'Green' },
      { english: 'Boat', vietnamese: 'Thuyền', pronunciation: '/boʊt/', wordType: 'noun', colorHint: 'yellow' },
      { english: 'Plane', vietnamese: 'Máy bay', pronunciation: '/pleɪn/', wordType: 'noun', colorHint: 'white' }
    ],
    qaByAge: {
      '3-4': [
        {
          questionEnglish: 'What can you see?',
          questionVietnamese: 'Con nhìn thấy gì?',
          questionPronunciation: '/wɒt kæn juː siː/',
          answerEnglish: 'I can see a red bus.',
          shortAnswerEnglish: 'A red bus.',
          answerVietnamese: 'Con nhìn thấy chiếc xe buýt màu đỏ.',
          answerPronunciation: '/aɪ kæn siː ə red bʌs/'
        },
        {
          questionEnglish: 'What is it?',
          questionVietnamese: 'Đây là cái gì?',
          questionPronunciation: '/wɒt ɪz ɪt/',
          answerEnglish: 'It is a car.',
          shortAnswerEnglish: 'A car.',
          answerVietnamese: 'Đó là chiếc ô tô.',
          answerPronunciation: '/ɪt ɪz ə kɑːr/'
        }
      ],
      '4-5': [
        {
          questionEnglish: 'What can you see?',
          questionVietnamese: 'Con nhìn thấy gì?',
          questionPronunciation: '/wɒt kæn juː siː/',
          answerEnglish: 'I can see a red bus.',
          answerVietnamese: 'Con nhìn thấy một chiếc xe buýt màu đỏ.',
          answerPronunciation: '/aɪ kæn siː ə red bʌs/'
        },
        {
          questionEnglish: 'How do you go?',
          questionVietnamese: 'Con đi bằng phương tiện gì?',
          questionPronunciation: '/haʊ duː juː ɡoʊ/',
          answerEnglish: 'I go by bike.',
          answerVietnamese: 'Con đi bằng xe đạp.',
          answerPronunciation: '/aɪ ɡoʊ baɪ baɪk/'
        }
      ],
      '5-6': [
        {
          questionEnglish: 'What can you see on the street?',
          questionVietnamese: 'Con nhìn thấy gì trên đường phố?',
          questionPronunciation: '/wɒt kæn juː siː ɒn ðə striːt/',
          answerEnglish: 'I can see a red bus and a blue car.',
          answerVietnamese: 'Con thấy một chiếc xe buýt đỏ và một chiếc ô tô xanh.',
          answerPronunciation: '/aɪ kæn siː ə red bʌs ænd ə bluː kɑːr/'
        },
        {
          questionEnglish: 'How do you go to school?',
          questionVietnamese: 'Con đi đến trường bằng gì?',
          questionPronunciation: '/haʊ duː juː ɡoʊ tuː skuːl/',
          answerEnglish: 'I go to school by bus with my friends.',
          answerVietnamese: 'Con đi học bằng xe buýt cùng các bạn.',
          answerPronunciation: '/aɪ ɡoʊ tuː skuːl baɪ bʌs wɪð maɪ frendz/'
        }
      ]
    },
    lessonPacks: [
      {
        lessonOrder: 1,
        subTitleEn: 'Vocabulary & Phonics',
        subTitleVi: 'Từ vựng & Phát âm',
        focus: 'VOCABULARY',
        descriptionVi: 'Làm quen các phương tiện giao thông quen thuộc và phát âm chuẩn',
        vocabularies: [
          { english: 'Car', vietnamese: 'Ô tô', pronunciation: '/kɑːr/', wordType: 'noun' },
          { english: 'Bus', vietnamese: 'Xe buýt', pronunciation: '/bʌs/', wordType: 'noun' },
          { english: 'Train', vietnamese: 'Tàu hỏa', pronunciation: '/treɪn/', wordType: 'noun' },
          { english: 'Bike', vietnamese: 'Xe đạp', pronunciation: '/baɪk/', wordType: 'noun' }
        ],
        qaByAge: {
          '3-4': [
            { questionEnglish: 'What is it?', questionVietnamese: 'Đây là cái gì?', questionPronunciation: '/wɒt ɪz ɪt/', answerEnglish: 'It is a car.', answerVietnamese: 'Đó là chiếc ô tô.', answerPronunciation: '/ɪt ɪz ə kɑːr/' },
            { questionEnglish: 'What can you see?', questionVietnamese: 'Con nhìn thấy gì?', questionPronunciation: '/wɒt kæn juː siː/', answerEnglish: 'I can see a red bus.', answerVietnamese: 'Con nhìn thấy chiếc xe buýt màu đỏ.', answerPronunciation: '/aɪ kæn siː ə red bʌs/' }
          ],
          '4-5': [
            { questionEnglish: 'What is it?', questionVietnamese: 'Đây là cái gì?', questionPronunciation: '/wɒt ɪz ɪt/', answerEnglish: 'It is a red car.', answerVietnamese: 'Đó là một chiếc ô tô màu đỏ.', answerPronunciation: '/ɪt ɪz ə red kɑːr/' },
            { questionEnglish: 'What can you see?', questionVietnamese: 'Con nhìn thấy gì?', questionPronunciation: '/wɒt kæn juː siː/', answerEnglish: 'I can see a long train.', answerVietnamese: 'Con thấy một đoàn tàu hỏa dài.', answerPronunciation: '/aɪ kæn siː ə lɒŋ treɪn/' }
          ],
          '5-6': [
            { questionEnglish: 'What vehicles do you see?', questionVietnamese: 'Con nhìn thấy những xe gì?', questionPronunciation: '/wɒt ˈviː.ɪ.kəlz duː juː siː/', answerEnglish: 'I can see a red bus and a blue car.', answerVietnamese: 'Con thấy một chiếc xe buýt đỏ và một chiếc ô tô xanh.', answerPronunciation: '/aɪ kæn siː ə red bʌs ænd ə bluː kɑːr/' },
            { questionEnglish: 'Do you like the train?', questionVietnamese: 'Con có thích đi tàu hỏa không?', questionPronunciation: '/duː juː laɪk ðə treɪn/', answerEnglish: 'Yes, I like the train very much.', answerVietnamese: 'Dạ có, con rất thích đi tàu hỏa.', answerPronunciation: '/jes aɪ laɪk ðə treɪn ˈver.i mʌtʃ/' }
          ]
        }
      },
      {
        lessonOrder: 2,
        subTitleEn: 'Sentence Patterns & Speaking',
        subTitleVi: 'Mẫu câu & Giao tiếp',
        focus: 'SPEAKING',
        descriptionVi: 'Thực hành hỏi đáp về cách di chuyển và các phương tiện trên không, dưới nước',
        vocabularies: [
          { english: 'Boat', vietnamese: 'Thuyền', pronunciation: '/boʊt/', wordType: 'noun' },
          { english: 'Plane', vietnamese: 'Máy bay', pronunciation: '/pleɪn/', wordType: 'noun' },
          { english: 'Truck', vietnamese: 'Xe tải', pronunciation: '/trʌk/', wordType: 'noun' },
          { english: 'Helicopter', vietnamese: 'Trực thăng', pronunciation: '/ˈhel.əˌkɑːp.tər/', wordType: 'noun' }
        ],
        qaByAge: {
          '3-4': [
            { questionEnglish: 'How do you go?', questionVietnamese: 'Con đi bằng phương tiện gì?', questionPronunciation: '/haʊ duː juː ɡoʊ/', answerEnglish: 'I go by bike.', answerVietnamese: 'Con đi bằng xe đạp.', answerPronunciation: '/aɪ ɡoʊ baɪ baɪk/' },
            { questionEnglish: 'Look up! What is it?', questionVietnamese: 'Nhìn lên kìa! Đó là cái gì?', questionPronunciation: '/lʊk ʌp wɒt ɪz ɪt/', answerEnglish: 'It is a big plane.', answerVietnamese: 'Đó là một chiếc máy bay to.', answerPronunciation: '/ɪt ɪz ə bɪɡ pleɪn/' }
          ],
          '4-5': [
            { questionEnglish: 'How do you go to school?', questionVietnamese: 'Con đi học bằng gì?', questionPronunciation: '/haʊ duː juː ɡoʊ tuː skuːl/', answerEnglish: 'I go to school by bus.', answerVietnamese: 'Con đến trường bằng xe buýt.', answerPronunciation: '/aɪ ɡoʊ tuː skuːl baɪ bʌs/' },
            { questionEnglish: 'Where is the boat?', questionVietnamese: 'Chiếc thuyền ở đâu?', questionPronunciation: '/wer ɪz ðə boʊt/', answerEnglish: 'The boat is on the water.', answerVietnamese: 'Chiếc thuyền đang ở trên mặt nước.', answerPronunciation: '/ðə boʊt ɪz ɒn ðə ˈwɔː.tər/' }
          ],
          '5-6': [
            { questionEnglish: 'How do you travel with family?', questionVietnamese: 'Gia đình con đi du lịch bằng gì?', questionPronunciation: '/haʊ duː juː ˈtræv.əl wɪð ˈfæm.əl.i/', answerEnglish: 'We go to the beach by plane.', answerVietnamese: 'Cả nhà con đi máy bay ra bãi biển.', answerPronunciation: '/wiː ɡoʊ tuː ðə biːtʃ baɪ pleɪn/' },
            { questionEnglish: 'What does a truck carry?', questionVietnamese: 'Xe tải chở những gì?', questionPronunciation: '/wɒt dʌz ə trʌk ˈkær.i/', answerEnglish: 'The big truck carries heavy boxes.', answerVietnamese: 'Chiếc xe tải to chở các thùng hàng nặng.', answerPronunciation: '/ðə bɪɡ trʌk ˈkær.iz ˈhev.i ˈbɒk.sɪz/' }
          ]
        }
      },
      {
        lessonOrder: 3,
        subTitleEn: 'Story, Song & Good Values',
        subTitleVi: 'Câu chuyện, Bài hát & Lễ giáo',
        focus: 'STORY_VALUES',
        descriptionVi: 'Kể chuyện về bạn xe nhỏ, học an toàn giao thông và biết nhường nhịn bạn bè',
        vocabularies: [
          { english: 'Stop', vietnamese: 'Dừng lại', pronunciation: '/stɑːp/', wordType: 'verb' },
          { english: 'Go', vietnamese: 'Đi tiếp', pronunciation: '/ɡoʊ/', wordType: 'verb' },
          { english: 'Traffic light', vietnamese: 'Đèn giao thông', pronunciation: '/ˈtræf.ɪk laɪt/', wordType: 'noun' },
          { english: 'Helmet', vietnamese: 'Mũ bảo hiểm', pronunciation: '/ˈhel.mɪt/', wordType: 'noun' }
        ],
        qaByAge: {
          '3-4': [
            { questionEnglish: 'What does red light say?', questionVietnamese: 'Đèn đỏ báo hiệu gì?', questionPronunciation: '/wɒt dʌz red laɪt seɪ/', answerEnglish: 'Red light says stop!', answerVietnamese: 'Đèn đỏ bảo dừng lại!', answerPronunciation: '/red laɪt sez stɑːp/' },
            { questionEnglish: 'Wear your helmet, please.', questionVietnamese: 'Bé nhớ đội mũ bảo hiểm nhé.', questionPronunciation: '/wer jʊər ˈhel.mɪt pliːz/', answerEnglish: 'Yes, I wear my helmet.', answerVietnamese: 'Vâng, con đội mũ bảo hiểm.', answerPronunciation: '/jes aɪ wer maɪ ˈhel.mɪt/' }
          ],
          '4-5': [
            { questionEnglish: 'When do we stop?', questionVietnamese: 'Khi nào chúng ta phải dừng lại?', questionPronunciation: '/wen duː wiː stɑːp/', answerEnglish: 'We stop at the red light.', answerVietnamese: 'Chúng ta dừng lại khi có đèn đỏ.', answerPronunciation: '/wiː stɑːp æt ðə red laɪt/' },
            { questionEnglish: 'Why do we wear helmets?', questionVietnamese: 'Tại sao chúng mình cần đội mũ bảo hiểm?', questionPronunciation: '/waɪ duː wiː wer ˈhel.mɪts/', answerEnglish: 'A helmet keeps our head safe.', answerVietnamese: 'Mũ bảo hiểm bảo vệ đầu an toàn.', answerPronunciation: '/ə ˈhel.mɪt kiːps ˈaʊ.ər hed seɪf/' }
          ],
          '5-6': [
            { questionEnglish: 'How do you cross the street safely?', questionVietnamese: 'Làm sao để qua đường an toàn?', questionPronunciation: '/haʊ duː juː krɒs ðə striːt ˈseɪf.li/', answerEnglish: 'I hold my teacher\'s hand and look both ways.', answerVietnamese: 'Con nắm tay cô giáo và quan sát hai bên đường.', answerPronunciation: '/aɪ hoʊld maɪ ˈtiː.tʃərz hænd ænd lʊk boʊθ weɪz/' },
            { questionEnglish: 'What should we do on the school bus?', questionVietnamese: 'Chúng mình cần làm gì khi ngồi trên xe buýt?', questionPronunciation: '/wɒt ʃʊd wiː duː ɒn ðə skuːl bʌs/', answerEnglish: 'We sit quietly and fasten our seatbelt.', answerVietnamese: 'Chúng mình ngồi trật tự và thắt dây an toàn.', answerPronunciation: '/wiː sɪt ˈkwaɪət.li ænd ˈfæs.ən ˈaʊ.ər ˈsiːt.belt/' }
          ]
        }
      },
      {
        lessonOrder: 4,
        subTitleEn: 'Fun Mini Games & Review',
        subTitleVi: 'Ôn tập & Trò chơi củng cố',
        focus: 'REVIEW_GAMES',
        descriptionVi: 'Ôn tập tổng kết toàn Unit, nhận biết bến đỗ và tham gia trò chơi lái xe vui nhộn',
        vocabularies: [
          { english: 'Road', vietnamese: 'Con đường', pronunciation: '/roʊd/', wordType: 'noun' },
          { english: 'Station', vietnamese: 'Nhà ga', pronunciation: '/ˈsteɪ.ʃən/', wordType: 'noun' },
          { english: 'Airport', vietnamese: 'Sân bay', pronunciation: '/ˈer.pɔːrt/', wordType: 'noun' },
          { english: 'Ticket', vietnamese: 'Vé xe', pronunciation: '/ˈtɪk.ɪt/', wordType: 'noun' }
        ],
        qaByAge: {
          '3-4': [
            { questionEnglish: 'Where is the bus going?', questionVietnamese: 'Chiếc xe buýt đang đi đâu đấy?', questionPronunciation: '/wer ɪz ðə bʌs ˈɡoʊ.ɪŋ/', answerEnglish: 'The bus goes to school.', answerVietnamese: 'Xe buýt đang đến trường học.', answerPronunciation: '/ðə bʌs ɡoʊz tuː skuːl/' },
            { questionEnglish: 'Show me your ticket!', questionVietnamese: 'Bé cho cô xem vé xe nào!', questionPronunciation: '/ʃoʊ miː jʊər ˈtɪk.ɪt/', answerEnglish: 'Here is my little ticket!', answerVietnamese: 'Đây là chiếc vé nhỏ của con!', answerPronunciation: '/hɪr ɪz maɪ ˈlɪt.əl ˈtɪk.ɪt/' }
          ],
          '4-5': [
            { questionEnglish: 'Where do we catch the train?', questionVietnamese: 'Chúng ta đón tàu hỏa ở đâu?', questionPronunciation: '/wer duː wiː kætʃ ðə treɪn/', answerEnglish: 'We catch the train at the station.', answerVietnamese: 'Chúng mình đón tàu ở nhà ga.', answerPronunciation: '/wiː kætʃ ðə treɪn æt ðə ˈsteɪ.ʃən/' },
            { questionEnglish: 'Are you ready for the trip?', questionVietnamese: 'Bé đã sẵn sàng cho chuyến đi chưa?', questionPronunciation: '/ɑːr juː ˈred.i fɔːr ðə trɪp/', answerEnglish: 'Yes, I have my ticket and bag.', answerVietnamese: 'Dạ rồi, con đã có vé và túi xách.', answerPronunciation: '/jes aɪ hæv maɪ ˈtɪk.ɪt ænd bæɡ/' }
          ],
          '5-6': [
            { questionEnglish: 'Where do airplanes take off and land?', questionVietnamese: 'Máy bay cất cánh và hạ cánh ở đâu?', questionPronunciation: '/wer duː ˈer.pleɪnz teɪk ɒf ænd lænd/', answerEnglish: 'Airplanes take off and land at the airport.', answerVietnamese: 'Máy bay cất cánh và hạ cánh ở sân bay.', answerPronunciation: '/ˈer.pleɪnz teɪk ɒf ænd lænd æt ði ˈer.pɔːrt/' },
            { questionEnglish: 'What vehicle did you like best in this unit?', questionVietnamese: 'Trong Unit này con thích phương tiện nào nhất?', questionPronunciation: '/wɒt ˈviː.ɪ.kəl dɪd juː laɪk best ɪn ðɪs ˈjuː.nɪt/', answerEnglish: 'I like the red bus because it takes me to school.', answerVietnamese: 'Con thích xe buýt đỏ nhất vì xe đưa con đi học.', answerPronunciation: '/aɪ laɪk ðə red bʌs bɪˈkəz ɪt teɪks miː tuː skuːl/' }
          ]
        }
      }
    ]
  },
  {
    keywords: ['animal', 'pet', 'farm', 'zoo', 'động vật', 'con vật', 'thú'],
    category: 'Animals',
    suggestedLessonTitle: 'Cute Animals',
    suggestedVietnameseTitle: 'Những con vật đáng yêu',
    vocabularies: [
      { english: 'Dog', vietnamese: 'Con chó', pronunciation: '/dɒɡ/', wordType: 'noun' },
      { english: 'Cat', vietnamese: 'Con mèo', pronunciation: '/kæt/', wordType: 'noun' },
      { english: 'Duck', vietnamese: 'Con vịt', pronunciation: '/dʌk/', wordType: 'noun' },
      { english: 'Cow', vietnamese: 'Con bò', pronunciation: '/kaʊ/', wordType: 'noun' },
      { english: 'Bird', vietnamese: 'Con chim', pronunciation: '/bɜːrd/', wordType: 'noun' },
      { english: 'Bear', vietnamese: 'Con gấu', pronunciation: '/ber/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['fruit', 'food', 'eat', 'drink', 'trái cây', 'hoa quả', 'đồ ăn', 'thức ăn'],
    category: 'Fruits & Food',
    suggestedLessonTitle: 'Yummy Fruits',
    suggestedVietnameseTitle: 'Trái cây thơm ngon',
    vocabularies: [
      { english: 'Apple', vietnamese: 'Quả táo', pronunciation: '/ˈæp.əl/', wordType: 'noun' },
      { english: 'Banana', vietnamese: 'Quả chuối', pronunciation: '/bəˈnæn.ə/', wordType: 'noun' },
      { english: 'Orange', vietnamese: 'Quả cam', pronunciation: '/ˈɒr.ɪndʒ/', wordType: 'noun' },
      { english: 'Grape', vietnamese: 'Quả nho', pronunciation: '/ɡreɪp/', wordType: 'noun' },
      { english: 'Milk', vietnamese: 'Sữa', pronunciation: '/mɪlk/', wordType: 'noun' },
      { english: 'Cake', vietnamese: 'Bánh ngọt', pronunciation: '/keɪk/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['family', 'home', 'gia đình', 'người thân'],
    category: 'Family',
    suggestedLessonTitle: 'My Happy Family',
    suggestedVietnameseTitle: 'Gia đình hạnh phúc của bé',
    vocabularies: [
      { english: 'Mom', vietnamese: 'Mẹ', pronunciation: '/mɑːm/', wordType: 'noun' },
      { english: 'Dad', vietnamese: 'Bố', pronunciation: '/dæd/', wordType: 'noun' },
      { english: 'Baby', vietnamese: 'Em bé', pronunciation: '/ˈbeɪ.bi/', wordType: 'noun' },
      { english: 'Sister', vietnamese: 'Chị / Em gái', pronunciation: '/ˈsɪs.tər/', wordType: 'noun' },
      { english: 'Brother', vietnamese: 'Anh / Em trai', pronunciation: '/ˈbrʌð.ər/', wordType: 'noun' },
      { english: 'Grandma', vietnamese: 'Bà', pronunciation: '/ˈɡræn.mɑː/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['color', 'colour', 'shape', 'màu', 'màu sắc', 'hình'],
    category: 'Colors',
    suggestedLessonTitle: 'Bright Colors',
    suggestedVietnameseTitle: 'Sắc màu rực rỡ',
    vocabularies: [
      { english: 'Red', vietnamese: 'Màu đỏ', pronunciation: '/red/', wordType: 'color' },
      { english: 'Blue', vietnamese: 'Màu xanh dương', pronunciation: '/bluː/', wordType: 'color' },
      { english: 'Yellow', vietnamese: 'Màu vàng', pronunciation: '/ˈjel.oʊ/', wordType: 'color' },
      { english: 'Green', vietnamese: 'Màu xanh lá', pronunciation: '/ɡriːn/', wordType: 'color' },
      { english: 'Pink', vietnamese: 'Màu hồng', pronunciation: '/pɪŋk/', wordType: 'color' },
      { english: 'Black', vietnamese: 'Màu đen', pronunciation: '/blæk/', wordType: 'color' }
    ]
  },
  {
    keywords: ['toy', 'play', 'game', 'đồ chơi', 'trò chơi'],
    category: 'Toys',
    suggestedLessonTitle: 'My Fun Toys',
    suggestedVietnameseTitle: 'Đồ chơi của bé',
    vocabularies: [
      { english: 'Ball', vietnamese: 'Quả bóng', pronunciation: '/bɔːl/', wordType: 'noun' },
      { english: 'Doll', vietnamese: 'Búp bê', pronunciation: '/dɒl/', wordType: 'noun' },
      { english: 'Kite', vietnamese: 'Cánh diều', pronunciation: '/kaɪt/', wordType: 'noun' },
      { english: 'Block', vietnamese: 'Khối xếp hình', pronunciation: '/blɒk/', wordType: 'noun' },
      { english: 'Balloon', vietnamese: 'Bóng bay', pronunciation: '/bəˈluːn/', wordType: 'noun' },
      { english: 'Bike', vietnamese: 'Xe đạp', pronunciation: '/baɪk/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['body', 'face', 'hand', 'cơ thể', 'bộ phận', 'khuôn mặt'],
    category: 'Body Parts',
    suggestedLessonTitle: 'My Body',
    suggestedVietnameseTitle: 'Cơ thể của bé',
    vocabularies: [
      { english: 'Eye', vietnamese: 'Đôi mắt', pronunciation: '/aɪ/', wordType: 'noun' },
      { english: 'Ear', vietnamese: 'Đôi tai', pronunciation: '/ɪr/', wordType: 'noun' },
      { english: 'Nose', vietnamese: 'Cái mũi', pronunciation: '/noʊz/', wordType: 'noun' },
      { english: 'Mouth', vietnamese: 'Cái miệng', pronunciation: '/maʊθ/', wordType: 'noun' },
      { english: 'Hand', vietnamese: 'Bàn tay', pronunciation: '/hænd/', wordType: 'noun' },
      { english: 'Arm', vietnamese: 'Cánh tay', pronunciation: '/ɑːrm/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['weather', 'nature', 'sky', 'thời tiết', 'thiên nhiên', 'bầu trời'],
    category: 'Weather & Nature',
    suggestedLessonTitle: 'Sunny Sky',
    suggestedVietnameseTitle: 'Thời tiết và thiên nhiên',
    vocabularies: [
      { english: 'Sun', vietnamese: 'Mặt trời', pronunciation: '/sʌn/', wordType: 'noun' },
      { english: 'Rain', vietnamese: 'Cơn mưa', pronunciation: '/reɪn/', wordType: 'noun' },
      { english: 'Cloud', vietnamese: 'Đám mây', pronunciation: '/klaʊd/', wordType: 'noun' },
      { english: 'Tree', vietnamese: 'Cái cây', pronunciation: '/triː/', wordType: 'noun' },
      { english: 'Star', vietnamese: 'Ngôi sao', pronunciation: '/stɑːr/', wordType: 'noun' },
      { english: 'Wind', vietnamese: 'Cơn gió', pronunciation: '/wɪnd/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['cloth', 'wear', 'dress', 'trang phục', 'quần áo'],
    category: 'Clothes',
    suggestedLessonTitle: 'My Clothes',
    suggestedVietnameseTitle: 'Trang phục của bé',
    vocabularies: [
      { english: 'Hat', vietnamese: 'Cái mũ', pronunciation: '/hæt/', wordType: 'noun' },
      { english: 'Shirt', vietnamese: 'Áo sơ mi', pronunciation: '/ʃɜːrt/', wordType: 'noun' },
      { english: 'Dress', vietnamese: 'Cái váy', pronunciation: '/dres/', wordType: 'noun' },
      { english: 'Shoes', vietnamese: 'Đôi giày', pronunciation: '/ʃuːz/', wordType: 'noun' },
      { english: 'Socks', vietnamese: 'Đôi tất', pronunciation: '/sɒks/', wordType: 'noun' },
      { english: 'Coat', vietnamese: 'Áo khoác', pronunciation: '/koʊt/', wordType: 'noun' }
    ]
  },
  {
    keywords: ['school', 'class', 'study', 'trường học', 'lớp học', 'đồ dùng học tập'],
    category: 'School',
    suggestedLessonTitle: 'My School',
    suggestedVietnameseTitle: 'Trường học của bé',
    vocabularies: [
      { english: 'Book', vietnamese: 'Quyển sách', pronunciation: '/bʊk/', wordType: 'noun' },
      { english: 'Bag', vietnamese: 'Cặp sách', pronunciation: '/bæɡ/', wordType: 'noun' },
      { english: 'Pen', vietnamese: 'Cây bút', pronunciation: '/pen/', wordType: 'noun' },
      { english: 'Desk', vietnamese: 'Cái bàn', pronunciation: '/desk/', wordType: 'noun' },
      { english: 'Chair', vietnamese: 'Cái ghế', pronunciation: '/tʃer/', wordType: 'noun' },
      { english: 'Teacher', vietnamese: 'Cô giáo', pronunciation: '/ˈtiː.tʃər/', wordType: 'noun' }
    ]
  }
];

const AGE_CURRICULUM_RULES = {
  '3-4': {
    ageGroupCode: '3-4',
    bookNumber: 1,
    title: 'Chuẩn lứa tuổi Mầm (3–4 tuổi)',
    ruleSummary: 'Trẻ 3–4 tuổi phát âm từ đơn 1–2 âm tiết; mẫu câu trẻ nói ngắn gọn 2–4 từ (tránh câu ghép phức tạp).',
    maxAnswerWords: 4,
    maxQuestionWords: 5
  },
  '4-5': {
    ageGroupCode: '4-5',
    bookNumber: 2,
    title: 'Chuẩn lứa tuổi Chồi (4–5 tuổi)',
    ruleSummary: 'Trẻ 4–5 tuổi nói câu đơn hoàn chỉnh 3–6 từ (VD: "I can see a red bus.").',
    maxAnswerWords: 6,
    maxQuestionWords: 7
  },
  '5-6': {
    ageGroupCode: '5-6',
    bookNumber: 3,
    title: 'Chuẩn lứa tuổi Lá (5–6 tuổi)',
    ruleSummary: 'Trẻ 5–6 tuổi sử dụng câu mở rộng và câu ghép ngắn 5–10 từ để miêu tả hoặc giải thích đơn giản.',
    maxAnswerWords: 10,
    maxQuestionWords: 10
  }
};

function buildDefaultQaPairsForAge(words, ageGroupCode) {
  const w1 = (words[0]?.english || 'bus').toLowerCase();
  const w1Vi = (words[0]?.vietnamese || 'xe buýt').toLowerCase();
  const w2 = (words[1]?.english || 'car').toLowerCase();
  const w2Vi = (words[1]?.vietnamese || 'ô tô').toLowerCase();
  const w1Ipa = (words[0]?.pronunciation || '/bʌs/').replace(/^\/|\/$/g, '');
  const w2Ipa = (words[1]?.pronunciation || '/kɑːr/').replace(/^\/|\/$/g, '');

  if (ageGroupCode === '3-4') {
    return [
      {
        questionEnglish: 'What can you see?',
        questionVietnamese: 'Con nhìn thấy gì?',
        questionPronunciation: '/wɒt kæn juː siː/',
        answerEnglish: `I see a ${w1}.`,
        fullExampleSentence: `I can see a red ${w1}.`,
        answerVietnamese: `Con thấy ${w1Vi}.`,
        answerPronunciation: `/aɪ siː ə ${w1Ipa}/`
      },
      {
        questionEnglish: 'What is it?',
        questionVietnamese: 'Đây là cái gì?',
        questionPronunciation: '/wɒt ɪz ɪt/',
        answerEnglish: `It is a ${w2}.`,
        fullExampleSentence: `It is a ${w2}.`,
        answerVietnamese: `Đó là ${w2Vi}.`,
        answerPronunciation: `/ɪt ɪz ə ${w2Ipa}/`
      }
    ];
  }
  if (ageGroupCode === '5-6') {
    return [
      {
        questionEnglish: 'What can you see today?',
        questionVietnamese: 'Hôm nay con nhìn thấy gì?',
        questionPronunciation: '/wɒt kæn juː siː təˈdeɪ/',
        answerEnglish: `I can see a red ${w1} and a blue ${w2}.`,
        answerVietnamese: `Con nhìn thấy một ${w1Vi} màu đỏ và một ${w2Vi} màu xanh.`,
        answerPronunciation: `/aɪ kæn siː ə red ${w1Ipa} ænd ə bluː ${w2Ipa}/`
      },
      {
        questionEnglish: `Do you like the ${w1}?`,
        questionVietnamese: `Con có thích ${w1Vi} không?`,
        questionPronunciation: `/duː juː laɪk ðə ${w1Ipa}/`,
        answerEnglish: `Yes, I like the ${w1} very much.`,
        answerVietnamese: `Dạ có, con rất thích ${w1Vi}.`,
        answerPronunciation: `/jes aɪ laɪk ðə ${w1Ipa} ˈver.i mʌtʃ/`
      }
    ];
  }
  // 4-5 default
  return [
    {
      questionEnglish: 'What can you see?',
      questionVietnamese: 'Con nhìn thấy gì?',
      questionPronunciation: '/wɒt kæn juː siː/',
      answerEnglish: `I can see a red ${w1}.`,
      answerVietnamese: `Con nhìn thấy một ${w1Vi} màu đỏ.`,
      answerPronunciation: `/aɪ kæn siː ə red ${w1Ipa}/`
    },
    {
      questionEnglish: 'What is this?',
      questionVietnamese: 'Đây là cái gì?',
      questionPronunciation: '/wɒt ɪz ðɪs/',
      answerEnglish: `It is a big ${w2}.`,
      answerVietnamese: `Đó là một ${w2Vi} lớn.`,
      answerPronunciation: `/ɪt ɪz ə bɪɡ ${w2Ipa}/`
    }
  ];
}

function buildDistinctFourLessonsForTopic({
  matchedTemplate,
  safeAge,
  suggestedLessonTitle,
  suggestedVietnameseTitle,
  category,
  storyTitle
}) {
  if (Array.isArray(matchedTemplate?.lessonPacks) && matchedTemplate.lessonPacks.length === 4) {
    return matchedTemplate.lessonPacks.map(lp => {
      const vocabList = lp.vocabularies.map((item, idx) => ({
        order: idx + 1,
        english: item.english,
        vietnamese: item.vietnamese,
        pronunciation: item.pronunciation,
        wordType: item.wordType || 'noun',
        category,
        imageUrl: resolveVocabIllustrationUrl(item.english),
        imagePrompt: buildFlashcardImagePrompt(item.english, item.vietnamese, `${suggestedVietnameseTitle} - ${lp.subTitleVi}`)
      }));
      const sents = lp.qaByAge?.[safeAge]
        ? structuredClone(lp.qaByAge[safeAge])
        : buildDefaultQaPairsForAge(vocabList, safeAge);

      return {
        lessonOrder: lp.lessonOrder,
        title: `${suggestedLessonTitle} - Lesson ${lp.lessonOrder}: ${lp.subTitleEn}`,
        vietnameseTitle: `${suggestedVietnameseTitle} - Bài ${lp.lessonOrder}: ${lp.subTitleVi}`,
        description: lp.descriptionVi,
        focus: lp.focus,
        vocabularies: vocabList,
        sentencePairs: sents
      };
    });
  }

  // Dynamic fallback generator that guarantees 4 distinct lessons with distinct vocabularies and questions
  const baseVocabs = Array.isArray(matchedTemplate?.vocabularies) ? matchedTemplate.vocabularies : [];
  const part1 = baseVocabs.slice(0, 2);
  const part2 = baseVocabs.slice(2, 4);
  const part3 = baseVocabs.slice(4, 6);
  const part4 = [
    { english: 'Play', vietnamese: 'Chơi đùa', pronunciation: '/pleɪ/', wordType: 'verb' },
    { english: 'Happy', vietnamese: 'Vui vẻ', pronunciation: '/ˈhæp.i/', wordType: 'adjective' }
  ];

  const partitions = [
    {
      order: 1,
      en: 'Vocabulary & Phonics',
      vi: 'Từ vựng & Phát âm',
      desc: `Làm quen từ vựng cốt lõi và phát âm chuẩn chủ đề ${suggestedVietnameseTitle}`,
      focus: 'VOCABULARY',
      words: part1.length > 0 ? part1 : [{ english: 'Star', vietnamese: 'Ngôi sao', pronunciation: '/stɑːr/', wordType: 'noun' }]
    },
    {
      order: 2,
      en: 'Sentence Patterns & Speaking',
      vi: 'Mẫu câu & Giao tiếp',
      desc: `Thực hành hỏi đáp phản xạ giao tiếp tự tin chủ đề ${suggestedVietnameseTitle}`,
      focus: 'SPEAKING',
      words: part2.length > 0 ? part2 : [{ english: 'Sun', vietnamese: 'Mặt trời', pronunciation: '/sʌn/', wordType: 'noun' }]
    },
    {
      order: 3,
      en: 'Story, Song & Good Values',
      vi: 'Câu chuyện, Bài hát & Lễ giáo',
      desc: `Kể chuyện "${storyTitle}", hát vận động và bài học lễ giáo mầm non`,
      focus: 'STORY_VALUES',
      words: part3.length > 0 ? part3 : [{ english: 'Friend', vietnamese: 'Bạn bè', pronunciation: '/frend/', wordType: 'noun' }]
    },
    {
      order: 4,
      en: 'Fun Mini Games & Review',
      vi: 'Ôn tập & Trò chơi củng cố',
      desc: `Tổng hợp kiến thức toàn Unit qua trò chơi tương tác vui nhộn`,
      focus: 'REVIEW_GAMES',
      words: part4
    }
  ];

  return partitions.map(p => {
    const vocabList = p.words.map((item, idx) => ({
      order: idx + 1,
      english: item.english,
      vietnamese: item.vietnamese,
      pronunciation: item.pronunciation,
      wordType: item.wordType || 'noun',
      category,
      imageUrl: resolveVocabIllustrationUrl(item.english),
      imagePrompt: buildFlashcardImagePrompt(item.english, item.vietnamese, `${suggestedVietnameseTitle} - ${p.vi}`)
    }));
    const sents = buildDefaultQaPairsForAge(vocabList, safeAge);

    return {
      lessonOrder: p.order,
      title: `${suggestedLessonTitle} - Lesson ${p.order}: ${p.en}`,
      vietnameseTitle: `${suggestedVietnameseTitle} - Bài ${p.order}: ${p.vi}`,
      description: p.desc,
      focus: p.focus,
      vocabularies: vocabList,
      sentencePairs: sents
    };
  });
}
module.exports = {
  VOCAB_SLUG_ALIASES,
  AGE_CURRICULUM_RULES,
  PRESCHOOL_TOPIC_BANK,
  resolveVocabIllustrationUrl,
  buildFlashcardImagePrompt,
  buildDefaultQaPairsForAge,
  buildDistinctFourLessonsForTopic
};
