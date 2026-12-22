import { browserStorage } from '../utils/browserStorage';
import { fetchAllPages } from './adminPagination';
import type {
  ParentNoteRequest,
  ParentNoteSuggestions,
  SpeakingRequest,
  SpeakingFeedback,
  LessonPlanRequest,
  LessonPlan,
  VideoSeriesSummary,
  VideoSeriesDetail,
  VideoSeriesListMeta,
  VideoContinueItem,
  VideoEpisodeProgress,
  VideoEpisodeSummary,
  VideoCue,
  VideoProgressEvent,
  VocabNotebook,
  VocabDueList,
  VocabReviewSnapshot
} from '../types';

const BASE_URL = '/api';
// Request IDs are deduplication keys, not credentials; support classroom LAN browsers too.
const operationId = () => globalThis.crypto?.randomUUID?.() || 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

const getHeaders = () => {
  const token = browserStorage.getItem('kc_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

async function handleResponse(res: Response) {
  const contentType = res.headers.get('content-type') || '';
  let data: any = null;

  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    try {
      const text = await res.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message =
      data?.message ||
      (res.status === 502 || res.status === 503 || res.status === 504
        ? 'Không thể kết nối đến máy chủ Backend (Port 5000). Vui lòng đảm bảo backend server đang chạy.'
        : res.status === 404
        ? 'Không tìm thấy API yêu cầu (404 Not Found).'
        : `Yêu cầu thất bại (${res.status}): ${res.statusText || 'Lỗi kết nối'}`);
    throw Object.assign(new Error(message), { status: res.status, data });
  }

  if (data === null) {
    throw Object.assign(
      new Error('Phản hồi từ máy chủ không đúng định dạng JSON. Hãy đảm bảo Backend (Port 5000) đang chạy bình thường.'),
      { status: res.status }
    );
  }

  return data;
}

export const api = {
  async media(endpoint: string, signal?: AbortSignal) {
    const res = await fetch(`${BASE_URL}${endpoint}`, { signal, headers: getHeaders() });
    if (!res.ok) throw new Error('Không tải được minh chứng.');
    return res.blob();
  },
  async get(endpoint: string, signal?: AbortSignal) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      signal,
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async post(endpoint: string, body: any, signal?: AbortSignal) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: getHeaders(),
      signal,
      body: JSON.stringify(body)
    });
    return handleResponse(res);
  },

  async patch(endpoint: string, body?: any) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: body ? JSON.stringify(body) : undefined
    });
    return handleResponse(res);
  },

  async put(endpoint: string, body: any, signal?: AbortSignal, keepalive = false) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'PUT',
      headers: getHeaders(),
      signal,
      keepalive,
      body: JSON.stringify(body)
    });
    return handleResponse(res);
  },

  async delete(endpoint: string) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return handleResponse(res);
  }
};

async function assistantPost<T>(
  endpoint: string,
  body: ParentNoteRequest | SpeakingRequest | LessonPlanRequest | { targetWord: string; ageGroup?: string; audioBase64: string; mimeType: string },
  signal?: AbortSignal
): Promise<{ success: true; data: T }> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 30000);
  try {
    return await api.post(endpoint, body, controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export const aiApi = {
  capabilities: (signal?: AbortSignal) => api.get('/ai/capabilities', signal),
  evaluateAudio: (body: { targetWord: string; ageGroup?: string; audioBase64: string; mimeType: string }, signal?: AbortSignal) =>
    assistantPost<SpeakingFeedback>('/ai/evaluate-audio', body, signal),
  generateParentNote: (body: ParentNoteRequest, signal?: AbortSignal) =>
    assistantPost<ParentNoteSuggestions>('/ai/generate-parent-note', body, signal),
  evaluatePronunciation: (body: SpeakingRequest, signal?: AbortSignal) =>
    assistantPost<SpeakingFeedback>('/ai/evaluate-pronunciation', body, signal),
  generateLessonPlan: (body: LessonPlanRequest, signal?: AbortSignal) =>
    assistantPost<LessonPlan>('/ai/generate-lesson-plan', body, signal),
  // §3.7 — Class-wide vocabulary gap report (rule-based backend, no LLM).
  detectClassGaps: (classRoomId: string, lessonId?: string) =>
    api.get(`/ai/class-gaps?classRoomId=${classRoomId}${lessonId ? `&lessonId=${lessonId}` : ''}`)
};

// Auth API
export const authApi = {
  getChildAvatars: () => api.get('/auth/children-avatars'),
  childLogin: (payload: {
    avatar?: string;
    childId?: string;
    pin?: string;
    identifier?: string;
    email?: string;
    phone?: string;
    password?: string;
  }) => api.post('/auth/child-login', payload),
  childRegister: (payload: {
    name: string;
    identifier?: string;
    email?: string;
    phone?: string;
    password?: string;
    pin?: string;
    ageGroupCode: string;
    avatar?: string;
  }) => api.post('/auth/child-register', payload),
  adminLogin: (payload: { email: string; password: string }) =>
    api.post('/auth/admin-login', payload),
  teacherLogin: (payload: { email: string; password: string }) =>
    api.post('/auth/teacher-login', payload),
  getMe: () => api.get('/auth/me'),
  changePin: (payload: { currentPin?: string; newPin: string; recoveryPictures?: string[] }) =>
    api.post('/auth/change-pin', payload),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    api.post('/auth/change-password', payload),
  lookupStudent: (phone: string) =>
    api.post('/auth/lookup-student', { phone }),
  // Self-service account recovery (no email/SMS gateway needed).
  recoveryOptions: () => api.get('/auth/recovery-options'),
  recoveryBegin: (identifier: string) => api.post('/auth/recovery-begin', { identifier }),
  recoveryComplete: (payload: { token: string; pictures: string[]; newPin: string }) =>
    api.post('/auth/recovery-complete', payload),
  teacherRecoveryBegin: (email: string) => api.post('/auth/teacher-recovery-begin', { email }),
  teacherRecoveryComplete: (payload: { token: string; code: string; newPassword: string }) =>
    api.post('/auth/teacher-recovery-complete', payload),
  recoveryStatus: () => api.get('/auth/recovery-status'),
  recoverySetup: (payload: { currentPin: string; pictures: string[] }) =>
    api.post('/auth/recovery-setup', payload),
  rotateRecoveryCode: () => api.post('/auth/recovery-code', {})
};

// Topics API
export const topicsApi = {
  getTopics: (ageGroup?: string) =>
    api.get(`/topics${ageGroup ? `?ageGroup=${ageGroup}` : ''}`),
  getTopicById: (id: string) =>
    api.get(`/topics/${id}`),
  getLessonsByTopic: (topicId: string, ageGroup?: string, childId?: string) => {
    const params = new URLSearchParams();
    if (ageGroup) params.append('ageGroup', ageGroup);
    if (childId) params.append('childId', childId);
    const query = params.toString() ? `?${params.toString()}` : '';
    return api.get(`/topics/${topicId}/lessons${query}`);
  }
};

// Video learning library API
export interface VideoSeriesQuery {
  ageGroup?: string;
  level?: string;
  source?: string;
  hasDubbing?: boolean;
  favorite?: boolean;
  search?: string;
  childId?: string;
}

export const videoApi = {
  listSeries: (query: VideoSeriesQuery = {}) => {
    const params = new URLSearchParams();
    if (query.ageGroup) params.append('ageGroup', query.ageGroup);
    if (query.level) params.append('level', query.level);
    if (query.source) params.append('source', query.source);
    if (query.hasDubbing !== undefined) params.append('hasDubbing', query.hasDubbing ? '1' : '0');
    if (query.favorite) params.append('favorite', '1');
    if (query.search) params.append('search', query.search);
    if (query.childId) params.append('childId', query.childId);
    const qs = params.toString();
    return api.get(`/videos/series${qs ? `?${qs}` : ''}`) as Promise<{
      success: boolean;
      data: VideoSeriesSummary[];
      meta: VideoSeriesListMeta;
    }>;
  },
  getSeries: (idOrSlug: string) =>
    api.get(`/videos/series/${encodeURIComponent(idOrSlug)}`) as Promise<{
      success: boolean;
      data: VideoSeriesDetail;
    }>,
  getEpisode: (episodeId: string) =>
    api.get(`/videos/episodes/${encodeURIComponent(episodeId)}`) as Promise<{
      success: boolean;
      data: { episode: VideoEpisodeSummary; series: VideoSeriesSummary };
    }>,
  getCues: (episodeId: string) =>
    api.get(`/videos/episodes/${encodeURIComponent(episodeId)}/cues`) as Promise<{
      success: boolean;
      data: {
        cues: VideoCue[];
        count: number;
        source: 'stored' | 'source' | 'none';
        unavailable: boolean;
      };
    }>,
  getContinue: () =>
    api.get('/videos/continue') as Promise<{ success: boolean; data: VideoContinueItem[] }>,
  saveProgress: (episodeId: string, event: VideoProgressEvent, keepalive = false) =>
    api.put(`/videos/progress/${encodeURIComponent(episodeId)}`, { event }, undefined, keepalive) as Promise<{
      success: boolean;
      data: VideoEpisodeProgress & { updatedAt?: string; clipEnd: number };
    }>,
  toggleFavorite: (seriesId: string, favorite?: boolean) =>
    api.post(`/videos/series/${encodeURIComponent(seriesId)}/favorite`, { favorite }) as Promise<{
      success: boolean;
      data: { favorite: boolean };
    }>,
  report: (episodeId: string, content: string, cueIdx?: number) =>
    api.post('/videos/reports', { episodeId, content, cueIdx }) as Promise<{
      success: boolean;
      data: { _id: string; status: string; createdAt: string };
    }>
};

// Lessons API
export const lessonsApi = {
  getCurriculumPath: (ageGroup?: string, childId?: string) => {
    const params = new URLSearchParams();
    if (ageGroup) params.append('ageGroup', ageGroup);
    if (childId) params.append('childId', childId);
    const query = params.toString() ? `?${params.toString()}` : '';
    return api.get(`/lessons/curriculum-path${query}`);
  },
  getLessonById: (id: string) => api.get(`/lessons/${id}`),
  getLessonActivities: (id: string) => api.get(`/lessons/${id}/activities`)
};

// Vocabulary API
export const vocabularyApi = {
  getVocabulary: (ageGroup?: string, search?: string, topic?: string) => {
    const params = new URLSearchParams();
    if (ageGroup) params.append('ageGroup', ageGroup);
    if (search) params.append('search', search);
    if (topic) params.append('topic', topic);
    const query = params.toString() ? `?${params.toString()}` : '';
    return api.get(`/vocabulary${query}`);
  },
  getVocabularyById: (id: string) => api.get(`/vocabulary/${id}`)
};

// Activities API
export const activitiesApi = {
  getActivityById: (id: string) => api.get(`/activities/${id}`)
};

// Learning & Progress API
export const learningApi = {
  startSession: (lessonId: string, childId?: string) =>
    api.post('/learning/sessions', { lessonId, childId }),
  getSession: (id: string) =>
    api.get(`/learning/sessions/${id}`),
  submitActivityResult: (data: {
    activityId: string;
    lessonId: string;
    sessionId?: string;
    childId?: string;
    answers: any[];
    duration: number;
    submissionId?: string;
  }) => api.post('/learning/activity-results', { ...data, submissionId: data.submissionId || operationId() }),
  getChildProgress: (childId: string) =>
    api.get(`/children/${childId}/progress`)
};

// §1.3.1 — 3-stage pipeline: per-lesson stage completion (server = source of truth)
export const stageProgressApi = {
  getPlan: async (childId: string, lessonId: string) => {
    try {
      return await api.get(`/children/${childId}/progress/${lessonId}/plan`);
    } catch (err: any) {
      if (err?.status === 502 || err?.status === 500 || err?.status === 503 || err?.status === 504 || err?.name === 'TypeError') {
        if (import.meta.env?.DEV) console.warn('[ProgressService] Server 502/offline getting plan, using fallback');
        return { success: true, data: null, offline: true };
      }
      throw err;
    }
  },
  getLessonProgress: async (childId: string, lessonId: string) => {
    try {
      return await api.get(`/children/${childId}/progress/${lessonId}`);
    } catch (err: any) {
      if (err?.status === 502 || err?.status === 500 || err?.status === 503 || err?.status === 504 || err?.name === 'TypeError') {
        if (import.meta.env?.DEV) console.warn('[ProgressService] Server 502/offline getting progress, using localStorage fallback');
        return { success: true, data: null, offline: true };
      }
      throw err;
    }
  },
  completeStage: async (
    childId: string,
    lessonId: string,
    payload: { stage: 1 | 2 | 3; submissionId?: string; attemptToken?: string; visitedWordIds?: string[]; gameId?: string; answers?: Array<{wordId: string; round?: number; selectedId: string | null; wrongAttemptCount?: number; usedHint?: boolean}> }
  ) => {
    try {
      return await api.put(`/children/${childId}/progress/${lessonId}/stage`, payload);
    } catch (err: any) {
      if (err?.status === 502 || err?.status === 500 || err?.status === 503 || err?.status === 504 || err?.name === 'TypeError') {
        if (import.meta.env?.DEV) console.warn('[ProgressService] Server 502/offline saving stage progress, fallback to local');
        try {
          const key = `kc_stage${payload.stage}_${childId}_${lessonId}`;
          localStorage.setItem(key, 'true');
        } catch {}
        return { success: true, offline: true, data: payload };
      }
      throw err;
    }
  }
};

// Admin API
export const adminApi = {
  getStudentCompetency: (id: string) => api.get(`/admin/users/${id}/competency`),
  resetStaffPassword: (id: string, password: string, currentPassword?: string) => api.post(`/admin/users/${id}/reset-password`, { password, currentPassword }),
  getDashboardStats: () => api.get('/admin/dashboard'),
  getCurriculum: () => api.get('/admin/curriculum'),
  getDeepCurriculum: () => api.get('/admin/curriculum/deep'),

  // Curriculum Units, Lessons, Vocab
  createUnit: (data: { bookNumber: number; unitNumber: number; bigQuestion: string; storyTitle?: string; ageGroupCode?: string; values?: string | string[]; concept?: string; oracy?: string; displayOrder?: number }) =>
    api.post('/admin/curriculum/units', data),
  updateUnit: (id: string, data: any) =>
    api.put(`/admin/curriculum/units/${id}`, data),
  deleteUnit: (id: string) =>
    api.delete(`/admin/curriculum/units/${id}`),

  createLesson: (data: { title: string; vietnameseTitle?: string; description?: string; topicId?: string; unitId?: string; ageGroupCode?: string; displayOrder?: number; difficulty?: number }) =>
    api.post('/admin/curriculum/lessons', data),
  updateLesson: (id: string, data: any) =>
    api.put(`/admin/curriculum/lessons/${id}`, data),
  deleteLesson: (id: string) =>
    api.delete(`/admin/curriculum/lessons/${id}`),
  toggleLessonStatus: (id: string) =>
    api.patch(`/admin/lessons/${id}/status`),

  getLessonReadiness: (id: string) => api.get(`/admin/curriculum/lessons/${id}/readiness`),
  generateAiCurriculum: (data: { topic: string; ageGroup: string; mode?: 'unit' | 'lesson'; unitId?: string; existingLessonCount?: number }) =>
    api.post('/admin/curriculum/ai-generate', data),
  applyAiCurriculum: (data: {
    createNewUnit?: boolean;
    bookNumber?: number;
    lessonId?: string;
    unitId?: string;
    existingLessonCount?: number;
    ageGroupCode?: string;
    bigQuestion?: string;
    storyTitle?: string;
    values?: string;
    description?: string;
    unitLessons?: Array<{
      lessonOrder?: number;
      title: string;
      vietnameseTitle?: string;
      description?: string;
      focus?: string;
      vocabularies?: Array<{
        english: string;
        vietnamese: string;
        pronunciation?: string;
        wordType?: string;
        category?: string;
        imageUrl?: string;
        imagePrompt?: string;
      }>;
      sentencePairs?: Array<{
        questionEnglish: string;
        questionVietnamese?: string;
        questionPronunciation?: string;
        answerEnglish: string;
        answerVietnamese?: string;
        answerPronunciation?: string;
      }>;
    }>;
    suggestedLessonTitle?: string;
    suggestedVietnameseTitle?: string;
    category?: string;
    vocabularies: Array<{
      english: string;
      vietnamese: string;
      pronunciation?: string;
      wordType?: string;
      category?: string;
      imageUrl?: string;
      imagePrompt?: string;
    }>;
    sentencePairs: Array<{
      questionEnglish: string;
      questionVietnamese?: string;
      questionPronunciation?: string;
      answerEnglish: string;
      answerVietnamese?: string;
      answerPronunciation?: string;
    }>;
  }) => api.post('/admin/curriculum/ai-apply', data),
  createVocabulary: (data: { imageUrl?: string; audioUrl?: string; wordType?: string; status?: string; english: string; vietnamese: string; pronunciation?: string; category?: string; ageGroupCodes?: string[]; sourceUnits?: string[]; lessonId?: string }) =>
    api.post('/admin/curriculum/vocabularies', data),
  updateVocabulary: (id: string, data: any) =>
    api.put(`/admin/curriculum/vocabularies/${id}`, data),
  deleteVocabulary: (id: string) =>
    api.delete(`/admin/curriculum/vocabularies/${id}`),

  // Sentence Patterns (Mẫu câu)
  getSentencePatterns: (params?: { ageGroupCode?: string; contentType?: string; unitId?: string; lessonId?: string; search?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
      });
    }
    const qs = q.toString();
    return api.get(`/admin/sentences${qs ? `?${qs}` : ''}`);
  },
  createSentencePattern: (data: {
    contentType?: string;
    english: string;
    vietnamese?: string;
    pronunciation?: string;
    ageGroupCode?: string;
    sourceUnit?: string;
    lesson?: string;
    difficulty?: number;
    status?: string;
    isPair?: boolean;
    pairId?: string;
    relatedQuestion?: string;
    answers?: Array<{ english: string; vietnamese?: string; pronunciation?: string }>;
  }) => api.post('/admin/sentences', data),
  updateSentencePattern: (id: string, data: any) =>
    api.put(`/admin/sentences/${id}`, data),
  deleteSentencePattern: (id: string) =>
    api.delete(`/admin/sentences/${id}`),

  // Classrooms & Student Assignment
  getClassrooms: () =>
    api.get('/admin/classrooms'),
  getClassroomById: (id: string) =>
    api.get(`/admin/classrooms/${id}`),
  getClassroomFullDetail: (id: string) =>
    api.get(`/admin/classrooms/${id}/full-detail`),
  createClassroom: (data: {
    name: string;
    ageGroupCode: string;
    teacherId?: string;
    academicYear?: string;
    description?: string;
    students?: Array<{
      name: string;
      dob?: string;
      pin?: string;
      contact?: string;
      parentContact?: string;
      notes?: string;
      avatar?: string;
    }>;
  }) => api.post('/admin/classrooms', data),
  updateClassroom: (id: string, data: any) =>
    api.put(`/admin/classrooms/${id}`, data),
  deleteClassroom: (id: string) =>
    api.delete(`/admin/classrooms/${id}`),
  assignStudentsToClassroom: (id: string, studentIds: string[]) =>
    api.post(`/admin/classrooms/${id}/assign-students`, { studentIds }),
  addStudentToClassroom: (id: string, studentId: string, autoUpgradeAge?: boolean) =>
    api.post(`/admin/classrooms/${id}/students`, { studentId, autoUpgradeAge }),
  promoteStudentsToClassroom: (id: string, targetClassroomId: string, studentIds?: string[]) =>
    api.post(`/admin/classrooms/${id}/promote-students`, { targetClassroomId, studentIds }),
  rolloverClassroom: (
    id: string,
    data: { name: string; academicYear?: string; teacherId?: string; selectedStudentIds?: string[] }
  ) => api.post(`/admin/classrooms/${id}/rollover`, data),
  addIndividualStudentToClassroom: (
    id: string,
    data: { name: string; dob?: string; pin?: string; contact?: string; parentContact?: string }
  ) => api.post(`/admin/classrooms/${id}/students`, data),
  removeStudentFromClassroom: (id: string, studentId: string) =>
    api.delete(`/admin/classrooms/${id}/students/${studentId}`),
  assignTeacherToClassroom: (id: string, teacherId: string) =>
    api.put(`/admin/classrooms/${id}/teacher`, { teacherId }),
  assignTeacher: (id: string, teacherId: string) =>
    api.put(`/admin/classrooms/${id}/teacher`, { teacherId }),
  getClassroomCurriculumProgress: (id: string) =>
    api.get(`/admin/classrooms/${id}/curriculum-progress`),
  getClassroomSessions: (id: string) =>
    api.get(`/admin/classrooms/${id}/sessions`),
  updateClassroomCurriculumProgress: (id: string, data: any) =>
    api.put(`/admin/classrooms/${id}/curriculum-progress`, data),
  exportSystemBackup: () =>
    api.get('/admin/system/backup'),
  getBackupRestoreOverview: () =>
    api.get('/admin/system/backup/overview'),
  validateSystemBackup: (payload: { backupRaw?: string; backupData?: any; snapshotFilename?: string }) =>
    api.post('/admin/system/restore/validate', payload),
  restoreSystemBackup: (payload: {
    backupRaw?: string;
    backupData?: any;
    snapshotFilename?: string;
    fileName?: string;
    adminPassword?: string;
    confirmText?: string;
  }) => api.post('/admin/system/restore', payload),
  createServerSnapshot: (note?: string) =>
    api.post('/admin/system/snapshots', { note }),
  downloadServerSnapshot: (filename: string) =>
    api.get(`/admin/system/snapshots/${encodeURIComponent(filename)}`),
  deleteServerSnapshot: (filename: string) =>
    api.delete(`/admin/system/snapshots/${encodeURIComponent(filename)}`),
  importStudentsFromExcel: (
    classId: string,
    students: Array<{
      name: string;
      dob?: string;
      pin?: string;
      contact?: string;
      parentContact?: string;
      notes?: string;
      avatar?: string;
    }>
  ) => api.post(`/admin/classrooms/${classId}/import-students-excel`, { students }),
  exportClassroomExcel: (id: string) =>
    api.get(`/admin/classrooms/${id}/export-excel`),
  getUnassignedStudents: (params?: { ageGroupCode?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.ageGroupCode) q.append('ageGroupCode', params.ageGroupCode);
    if (params?.search) q.append('search', params.search);
    const qs = q.toString();
    return api.get(`/admin/students/unassigned${qs ? `?${qs}` : ''}`);
  },

  // User Management
  getUsers: (optsOrRole?: any, search?: string, page?: number, limit?: number) => {
    const q = new URLSearchParams();
    if (typeof optsOrRole === 'object' && optsOrRole !== null) {
      if (optsOrRole.role && optsOrRole.role !== 'ALL') q.append('role', optsOrRole.role);
      if (optsOrRole.search) q.append('search', optsOrRole.search);
      if (optsOrRole.page) q.append('page', String(optsOrRole.page));
      if (optsOrRole.limit) q.append('limit', String(optsOrRole.limit));
    } else {
      if (optsOrRole && optsOrRole !== 'ALL') q.append('role', optsOrRole);
      if (search) q.append('search', search);
      if (page) q.append('page', String(page));
      if (limit) q.append('limit', String(limit));
    }
    const qs = q.toString();
    return api.get(`/admin/users${qs ? `?${qs}` : ''}`);
  },
  createTeacher: (data: { name: string; username: string; email: string; password: string; contact?: string; avatar?: string; assignedClass?: string }) =>
    api.post('/admin/teachers', data),
  createChild: (data: {
    name: string;
    pin: string;
    dob?: string;
    avatar?: string;
    assignedClass?: string;
    email?: string;
    contact?: string;
    username?: string;
    password?: string;
    ageGroupCode?: string;
  }) =>
    api.post('/admin/children', data),
  bulkImportChildren: (data: {
    students: Array<{
      name: string;
      dob?: string;
      pin?: string;
      contact?: string;
      parentContact?: string;
      ageGroupCode?: string;
      avatar?: string;
    }>;
    classroomId?: string;
    defaultAgeGroupCode?: string;
  }) => api.post('/admin/children/bulk-import', data),
  updateUser: (id: string, data: any) =>
    api.put(`/admin/users/${id}`, data),
  deleteUser: (id: string) =>
    api.delete(`/admin/users/${id}`),
  resetChildPin: (id: string, pin: string) =>
    api.post(`/admin/users/${id}/reset-pin`, { pin }),
  toggleUserStatus: (id: string) =>
    api.patch(`/admin/users/${id}/status`),

  // Audit Logs & Settings
  getAuditLogs: (params?: {
    page?: number;
    limit?: number;
    action?: string;
    targetType?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    if (params?.action && params.action !== 'ALL') q.append('action', params.action);
    if (params?.targetType && params.targetType !== 'ALL') q.append('targetType', params.targetType);
    if (params?.search) q.append('search', params.search);
    if (params?.startDate) q.append('startDate', params.startDate);
    if (params?.endDate) q.append('endDate', params.endDate);
    const qs = q.toString();
    return api.get(`/admin/audit-logs${qs ? `?${qs}` : ''}`);
  },
  getAnalytics: () =>
    api.get('/admin/analytics/overview'),
  getSettings: () =>
    api.get('/admin/settings'),
  updateSettings: (data: any) =>
    api.put('/admin/settings', data),
  toggleTopicStatus: (id: string) =>
    api.patch(`/admin/topics/${id}/status`),

  // Schedule Management (Thời Khóa Biểu)
  getSchedules: (params?: { classroomId?: string; teacherId?: string; academicYear?: string; isActive?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.classroomId) q.append('classroomId', params.classroomId);
    if (params?.teacherId) q.append('teacherId', params.teacherId);
    if (params?.academicYear) q.append('academicYear', params.academicYear);
    if (params?.isActive !== undefined) q.append('isActive', String(params.isActive));
    const qs = q.toString();
    return api.get(`/admin/schedules${qs ? `?${qs}` : ''}`);
  },
  createSchedule: (data: any) =>
    api.post('/admin/schedules', data),
  updateSchedule: (id: string, data: any) =>
    api.put(`/admin/schedules/${id}`, data),
  getTeacherSchedule: (teacherId: string) =>
    api.get(`/admin/schedules/by-teacher/${teacherId}`),
  deleteSchedule: (id: string) =>
    api.delete(`/admin/schedules/${id}`),
  autoAssignCurriculumSchedules: () =>
    api.post('/admin/schedules/auto-assign-curriculum', {}),
  clearScheduleLessons: (classroomId?: string) =>
    api.post('/admin/schedules/clear-lessons', { classroomId }),

  // Activities & Games Management (Kho Trò chơi & Hoạt động)
  getActivities: (params?: {
    search?: string;
    activityType?: string;
    ageGroupCode?: string;
    lessonId?: string;
    status?: string;
    difficulty?: number | string;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.search) q.append('search', params.search);
    if (params?.activityType && params.activityType !== 'ALL') q.append('activityType', params.activityType);
    if (params?.ageGroupCode && params.ageGroupCode !== 'ALL') q.append('ageGroupCode', params.ageGroupCode);
    if (params?.lessonId && params.lessonId !== 'ALL') q.append('lessonId', params.lessonId);
    if (params?.status && params.status !== 'ALL') q.append('status', params.status);
    if (params?.difficulty && params.difficulty !== 'ALL') q.append('difficulty', String(params.difficulty));
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    const qs = q.toString();
    return api.get(`/admin/activities${qs ? `?${qs}` : ''}`);
  },
  getActivityById: (id: string) => api.get(`/admin/activities/${id}`),
  createActivity: (data: any) => api.post('/admin/activities', data),
  updateActivity: (id: string, data: any) => api.put(`/admin/activities/${id}`, data),
  deleteActivity: (id: string) => api.delete(`/admin/activities/${id}`),
  toggleActivityStatus: (id: string) => api.patch(`/admin/activities/${id}/status`),
  getGameCatalog: () => api.get('/admin/game-catalog'),
  getGameCatalogPreview: (lessonId: string) => api.get(`/admin/game-catalog/preview?lessonId=${lessonId}`),
  updateGameCatalog: (data: { revision: number; games: Array<{ gameId: string; enabled: boolean; displayOrder: number }> }) => api.put('/admin/game-catalog', data),
  getGameAnalytics: () => api.get('/admin/game-catalog/analytics'),
  getGameReadiness: () => api.get('/admin/game-catalog/readiness')
};

// Teacher API
export const teacherApi = {
  getDashboard: () => api.get('/teacher/dashboard'),
  getClasses: () => api.get('/teacher/classes'),
  getClassDetail: (id: string) => api.get(`/teacher/classes/${id}`),
  getClassCurriculumProgress: (id: string) => api.get(`/teacher/classes/${id}/curriculum-progress`),
  updateClass: (id: string, data: any) => api.put(`/teacher/classes/${id}`, data),
  getEligibleStudents: (id: string, search?: string) => api.get(`/teacher/classes/${id}/eligible-students${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  addStudents: (id: string, studentIds: string[]) => api.post(`/teacher/classes/${id}/students`, { studentIds }),
  removeStudent: (id: string, studentId: string) => api.delete(`/teacher/classes/${id}/students/${studentId}`),
  getClassAttendance: (id: string, date?: string) =>
    api.get(`/teacher/classes/${id}/attendance${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  saveClassAttendance: (id: string, data: { date?: string; records: any[]; note?: string }) =>
    api.post(`/teacher/classes/${id}/attendance`, data),
  getStudents: (params?: { search?: string; classRoomId?: string } | string) => {
    let qs = '';
    if (typeof params === 'string') {
      qs = params ? `?search=${encodeURIComponent(params)}` : '';
    } else if (params) {
      const q = new URLSearchParams();
      if (params.search) q.append('search', params.search);
      if (params.classRoomId) q.append('classRoomId', params.classRoomId);
      qs = q.toString() ? `?${q.toString()}` : '';
    }
    return api.get(`/teacher/students${qs}`);
  },
  getStudentOverview: (studentId: string) => api.get(`/teacher/students/${studentId}/overview`),
  getStudentHistory: (studentId: string) => api.get(`/teacher/students/${studentId}/history`),
  getStudentNotes: (studentId: string) => api.get(`/teacher/students/${studentId}/notes`),
  createTeacherNote: (data: { studentId: string; lessonId?: string; noteType: string; content: string }) =>
    api.post('/teacher/notes', data),
  getCurriculumOptions: (ageGroupCode?: string) => {
    const query = ageGroupCode ? `?ageGroupCode=${ageGroupCode}` : '';
    return api.get(`/teacher/curriculum-options${query}`);
  },
  getMySchedule: () =>
    api.get('/teacher/my-schedule'),
  getContent: (params = '') => api.get(`/teacher/content${params ? `?${params}` : ''}`),
  getLesson: (id: string) => api.get(`/teacher/lessons/${id}`),
  getActivity: (id: string) => api.get(`/teacher/activities/${id}`),
  updateNote: (id: string, data: any) => api.put(`/teacher/notes/${id}`, data),
  deleteNote: (id: string) => api.delete(`/teacher/notes/${id}`)
};

// Classroom Session API (Phase 3)
export const classroomSessionApi = {
  getSessions: async (params?: { status?: string; classroomId?: string }) => {
    const data = await fetchAllPages<any>(page => {
      const q = new URLSearchParams({ page: String(page), limit: '200' });
      if (params?.status) q.set('status', params.status);
      if (params?.classroomId) q.set('classroomId', params.classroomId);
      return api.get('/teacher/classroom-sessions?' + q);
    });
    return { success: true, data };
  },
  createSession: (data: {
    classroomId: string;
    isGapReview?: boolean;
    gapWords?: string;
    lessonId?: string;
    title?: string;
    activityIds?: string[];
    plannedDuration?: number;
    sessionNumber?: number;
    includeWarmup?: boolean;
    lessonPlan?: any;
    attendanceRecords?: any[];
    attendanceDate?: string;
    attendanceNote?: string;
  }) => api.post('/teacher/classroom-sessions', data),
  getSession: (id: string) => api.get(`/teacher/classroom-sessions/${id}`),
  deleteDraft: (id: string) => api.delete(`/teacher/classroom-sessions/${id}`),
  startSession: (id: string) =>
    api.post(`/teacher/classroom-sessions/${id}/start`, {}),
  endSession: (id: string, data: { coverage: 'COMPLETE' | 'CONTINUE' | 'REVIEW'; goalsCovered: string[]; reflection?: string }) =>
    api.post(`/teacher/classroom-sessions/${id}/end`, data),
  scoreStudent: (
    id: string,
    data: {
      studentId: string;
      stars?: number;
      correctDelta?: number;
      incorrectDelta?: number;
    }
  ) => api.post(`/teacher/classroom-sessions/${id}/score-student`, { operationId: operationId(), ...data }),
  scoreBulk: (
    id: string,
    data: {
      studentIds: string[];
      stars?: number;
      correctDelta?: number;
      incorrectDelta?: number;
    }
  ) => api.post(`/teacher/classroom-sessions/${id}/score-bulk`, { operationId: operationId(), ...data }),
  recordQuestionResult: (
    id: string,
    data: {
      activityId?: string;
      questionIndex?: number;
      promptText?: string;
      promptImageUrl?: string;
      studentAnswers: Array<{ studentId: string; result: 'CORRECT' | 'INCORRECT' | 'NOT_ANSWERED' }>;
    }
  ) => api.post(`/teacher/classroom-sessions/${id}/question-result`, data),
  updateActivityIndex: (id: string, index: number) =>
    api.patch(`/teacher/classroom-sessions/${id}/activity-index`, { index }),
  updateStudentAttendance: (id: string, studentId: string, attendance: 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT' = 'LATE') =>
    api.patch(`/teacher/classroom-sessions/${id}/students/${studentId}/attendance`, { attendance }),
  getSessionSummary: (id: string) =>
    api.get(`/teacher/classroom-sessions/${id}/summary`),
  reportOff: (data: { classroomId: string; date?: string; reason: string; note?: string; timeSlot?: { startTime: string; endTime: string } }) =>
    api.post('/teacher/classroom-sessions/report-off', data),
  cancelSession: (id: string, data: { reason: string; note?: string }) =>
    api.post(`/teacher/classroom-sessions/${id}/cancel`, data),
  restoreCancelledSession: (id: string) =>
    api.post(`/teacher/classroom-sessions/${id}/restore`, {})
};

// Vocabulary Mastery API (Phase 5)
export const vocabMasteryApi = {
  getChildMastery: (childId: string) =>
    api.get(`/children/${childId}/vocabulary-mastery`),
  syncMastery: (
    childId: string,
    records: Array<{
      vocabularyId: string;
      correctCount: number;
      wrongCount: number;
      attemptCount: number;
      streak: number;
    }>
  ) => api.post(`/children/${childId}/vocabulary-mastery`, { records }),
  recordPractice: (childId: string, vocabId: string, isCorrect: boolean, submissionId = operationId()) =>
    api.post(`/children/${childId}/vocabulary-mastery/${vocabId}/record`, {
      isCorrect, submissionId
    }),
  getStudentMastery: (studentId: string) =>
    api.get(`/teacher/students/${studentId}/vocabulary-mastery`)
};

// Vocabulary review schedule (single server module for Stage 2 + quick review)
export const vocabReviewApi = {
  getNotebook: (childId: string) =>
    api.get(`/children/${childId}/vocabulary-notebook`) as Promise<{ success: boolean; data: VocabNotebook }>,
  getDue: (childId: string, limit?: number) =>
    api.get(`/children/${childId}/vocabulary-review/due${limit ? `?limit=${limit}` : ''}`) as Promise<{ success: boolean; data: VocabDueList }>,
  record: (
    childId: string,
    vocabId: string,
    body: { isCorrect: boolean; wrongAttempts?: number; independent?: boolean; submissionId: string; activityType?: string }
  ) =>
    api.post(`/children/${childId}/vocabulary-review/${vocabId}`, body) as Promise<{ success: boolean; data: VocabReviewSnapshot }>
};

// Rewards API (§1.2 — server is the single source of truth)
export const rewardsApi = {
  getChildRewards: (childId: string) =>
    api.get(`/children/${childId}/rewards`),
  revealChest: (childId: string, unitId: string) =>
    api.post(`/children/${childId}/rewards/chests/${unitId}/reveal`, {})
};

// Cross-device MongoDB Client State API (replaces isolated localStorage for vocabStats, stage2Sessions, checkpoints, selfMarks, preferences)
export const clientStateApi = {
  getClientState: (childId: string) =>
    api.get(`/children/${childId}/client-state`) as Promise<{
      success: boolean;
      data: {
        child: string;
        vocabStats: Record<string, any>;
        vocabSelfMarks: Record<string, number>;
        lessonStates: Record<string, any>;
        stage2Sessions: any[];
        preferences: {
          videoAutoNext: boolean;
          flashcardFlipGuided: boolean;
          enableSpeakCoach: boolean;
        };
      };
    }>,
  updateClientState: (
    childId: string,
    payload: {
      vocabStats?: Record<string, any>;
      vocabSelfMarks?: Record<string, number>;
      lessonId?: string;
      lessonState?: Record<string, any>;
      stage2Session?: any;
      preferences?: {
        videoAutoNext?: boolean;
        flashcardFlipGuided?: boolean;
        enableSpeakCoach?: boolean;
      };
    }
  ) => api.put(`/children/${childId}/client-state`, payload),
  clearVocabStats: (childId: string) =>
    api.delete(`/children/${childId}/client-state/vocab-stats`),
};

// Sentence-pattern teaching API (teacher classroom screen, Mongo languagecontents)
export const sentenceApi = {
  getPatterns: (params: {
    ageGroupCode?: string;
    unitId?: string;
    lessonId?: string;
    topicId?: string;
    contentType?: string;
    search?: string;
  } = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.append(k, String(v));
    });
    const qs = q.toString();
    return api.get(`/teacher/sentence-patterns${qs ? `?${qs}` : ''}`);
  },
  getUnitsOverview: (params: { ageGroupCode?: string; contentType?: string } = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.append(k, String(v));
    });
    const qs = q.toString();
    return api.get(`/teacher/sentence-patterns/units-overview${qs ? `?${qs}` : ''}`);
  }
};

// Parent Notification API (Phase 9)
export const parentNotificationApi = {
  sendNotification: (data: {
    childId: string;
    subject?: string;
    sessionId?: string;
    teacherNote?: string;
    templateType?: 'SESSION_REPORT' | 'PROGRESS_UPDATE' | 'GENERAL';
    score?: number;
    vocabMastered?: number;
    vocabTotal?: number;
    stars?: number;
    accuracy?: number;
  }) => api.post('/teacher/parent-notifications', data),
  sendBulkNotifications: (data: {
    sessionId?: string;
    templateType?: string;
    childReports: Array<{
      childId: string;
      score?: number;
      vocabMastered?: number;
      vocabTotal?: number;
      stars?: number;
      accuracy?: number;
      teacherNote?: string;
    }>;
  }) => api.post('/teacher/parent-notifications/bulk', data),
  getNotifications: (childId?: string) => {
    const q = childId ? `?childId=${childId}` : '';
    return api.get(`/teacher/parent-notifications${q}`);
  },
  getChildNotifications: (childId: string) =>
    api.get(`/teacher/parent-notifications/child/${childId}`),
  getChildNotificationsForParent: (childId: string) =>
    api.get(`/children/${childId}/parent-notifications`),
  markAsReadByParent: (childId: string, id: string) =>
    api.patch(`/children/${childId}/parent-notifications/${id}/read`, {}),
  sendParentFeedback: (childId: string, id: string, data: { message: string; senderName?: string }) =>
    api.post(`/children/${childId}/parent-notifications/${id}/feedback`, data),
  getParentFeedback: () =>
    api.get('/teacher/parent-feedback'),
  getChildSchedule: (childId: string) =>
    api.get(`/children/${childId}/schedule`)
};

export const streakApi = {
  getStreak: (childId: string) =>
    api.get(`/children/${childId}/streak`),
  testStreakLevel: (childId: string, streak: number) =>
    api.post(`/children/${childId}/streak/test-level`, { streak })
};

export const videoSpeakingApi = {
  assess: (payload: { audioBase64: string; referenceText: string; language?: string }) =>
    api.post('/videos/speaking/assess', payload)
};

