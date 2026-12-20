import type { WorldWaypoint } from '../../game/expansions';
import type { BiomeType } from '../../game/world';
import { tBiome, tDimension } from '../../game/i18n';
import { ensureMinecraftFolder } from '../googleDrive';
import firebaseConfig from '../../../firebase-applet-config.json';
import { CALENDAR_API, CHAT_API, CHAT_CONSOLE_CONFIG_URL, CLASSROOM_API, type CalendarEventItem, ChatAppNotConfiguredError, type ChatMessageItem, type ChatSpaceItem, type ContactSummary, DOCS_API, DRIVE_API, DRIVE_UPLOAD_API, type DriveDocSummary, FORMS_API, type GoogleTaskItem, KEEP_API, MEET_API, PEOPLE_API, SLIDES_API, TASKS_API, type TaskListItem, WorkspaceAuthError, type WorkspaceWorldContext, buildCalendarEventPayload, buildMinecraftChronicleText, createCalendarEvent, createGoogleTask, createMinecraftDoc, createMinecraftPresentation, deleteCalendarEvent, deleteGoogleTask, detectChatNotConfiguredError, escapeDriveQuery, extractDocPlainText, extractSlideSummary, formatContactSummary, getGoogleDocContent, getPresentationOverview, listCalendarEvents, listChatMessages, listChatSpaces, listGoogleDocs, listGoogleSlides, listTaskLists, listTasksInList, sanitizeFormId, toggleGoogleTaskStatus, workspaceFetch } from './workspaceCore';

export async function sendChatMessage(accessToken: string, spaceName: string, text: string): Promise<void> {
  const safeSpace = spaceName.replace(/^\/+/, '');
  await workspaceFetch(`${CHAT_API}/${safeSpace}/messages`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ text: text.trim().slice(0, 2000) }),
  });
}

// ============================================================================
// 6. GOOGLE FORMS
// ============================================================================

export interface FormDetail {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  questions: Array<{ title: string }>;
}

export interface FormResponseSummary {
  responseId: string;
  lastSubmittedTime: string;
  answerCount: number;
}

export async function listGoogleForms(accessToken: string, search = ''): Promise<DriveDocSummary[]> {
  const clauses = ["mimeType = 'application/vnd.google-apps.form'", 'trashed = false'];
  if (search.trim()) clauses.push(`name contains '${escapeDriveQuery(search.trim())}'`);
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
  });
  const res = await workspaceFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveDocSummary[] };
  return data.files || [];
}

export async function getGoogleForm(accessToken: string, rawFormId: string): Promise<FormDetail> {
  const safeFormId = sanitizeFormId(rawFormId);
  const res = await workspaceFetch(`${FORMS_API}/forms/${safeFormId}`, accessToken);
  const form = (await res.json()) as {
    formId: string;
    info?: { title?: string; description?: string };
    responderUri?: string;
    items?: Array<{ title?: string }>;
  };
  return {
    formId: form.formId,
    title: form.info?.title || 'Форма Google',
    description: form.info?.description || '',
    responderUri: form.responderUri || `https://docs.google.com/forms/d/${form.formId}/viewform`,
    questions: (form.items || []).map((it) => ({ title: it.title || 'Вопрос' })),
  };
}

export async function listFormResponses(
  accessToken: string,
  rawFormId: string,
): Promise<FormResponseSummary[]> {
  const safeFormId = sanitizeFormId(rawFormId);
  const res = await workspaceFetch(`${FORMS_API}/forms/${safeFormId}/responses?pageSize=20`, accessToken);
  const data = (await res.json()) as {
    responses?: Array<{
      responseId: string;
      lastSubmittedTime?: string;
      answers?: Record<string, unknown>;
    }>;
  };
  return (data.responses || []).map((r) => ({
    responseId: r.responseId,
    lastSubmittedTime: r.lastSubmittedTime || '',
    answerCount: r.answers ? Object.keys(r.answers).length : 0,
  }));
}

export async function createMinecraftPollForm(
  accessToken: string,
  title: string,
  questionTitle: string,
  options: string[],
): Promise<FormDetail> {
  const cleanTitle = title.trim().slice(0, 100) || 'Опрос игроков Minecraft';
  const createRes = await workspaceFetch(`${FORMS_API}/forms`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ info: { title: cleanTitle, documentTitle: cleanTitle } }),
  });
  const created = (await createRes.json()) as { formId: string; responderUri?: string };
  const safeFormId = sanitizeFormId(created.formId);
  const cleanOptions = options
    .map((o) => o.trim())
    .filter(Boolean)
    .slice(0, 8);
  await workspaceFetch(`${FORMS_API}/forms/${safeFormId}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      requests: [
        {
          createItem: {
            item: {
              title: questionTitle.trim() || 'Во что играем на следующей сессии Minecraft?',
              questionItem: {
                question: {
                  required: true,
                  choiceQuestion: {
                    type: 'RADIO',
                    options: (cleanOptions.length >= 2
                      ? cleanOptions
                      : ['Выживание и поход в Незер', 'Строительство базы в творчестве', 'Победа над Драконом Энда']
                    ).map((value) => ({ value })),
                  },
                },
              },
            },
            location: { index: 0 },
          },
        },
      ],
    }),
  });
  return getGoogleForm(accessToken, created.formId);
}

// ============================================================================
// 7. GOOGLE KEEP (Enterprise Keep API + Drive Notes sync for consumer Gmail)
// ============================================================================

export interface KeepOrDriveNote {
  id: string;
  title: string;
  body: string;
  source: 'keep' | 'drive';
  modifiedTime?: string;
}

export async function listMinecraftNotes(accessToken: string): Promise<{
  notes: KeepOrDriveNote[];
  keepApiAvailable: boolean;
}> {
  // First attempt Enterprise Google Keep API
  try {
    const res = await fetch(`${KEEP_API}/notes?pageSize=20`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        notes?: Array<{
          name: string;
          title?: string;
          body?: { text?: { text?: string } };
          updateTime?: string;
        }>;
      };
      return {
        keepApiAvailable: true,
        notes: (data.notes || []).map((n) => ({
          id: n.name,
          title: n.title || 'Заметка Keep',
          body: n.body?.text?.text || '',
          source: 'keep' as const,
          modifiedTime: n.updateTime,
        })),
      };
    }
  } catch {
    // Fall through to Google Drive-synced notes for consumer @gmail.com accounts
  }

  // Consumer-safe synced notes in "Minecraft Миры" Google Drive folder
  const folderId = await ensureMinecraftFolder(accessToken);
  const q = `'${escapeDriveQuery(folderId)}' in parents and name contains '.mcnote.txt' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
  });
  const listRes = await workspaceFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const listJson = (await listRes.json()) as { files?: Array<{ id: string; name: string; modifiedTime?: string }> };
  const files = listJson.files || [];
  const notes = await Promise.all(
    files.slice(0, 12).map(async (f) => {
      const contentRes = await workspaceFetch(`${DRIVE_API}/files/${encodeURIComponent(f.id)}?alt=media`, accessToken);
      const body = await contentRes.text();
      return {
        id: f.id,
        title: f.name.replace(/\.mcnote\.txt$/i, ''),
        body,
        source: 'drive' as const,
        modifiedTime: f.modifiedTime,
      };
    }),
  );
  return { notes, keepApiAvailable: false };
}

export async function createMinecraftNote(
  accessToken: string,
  title: string,
  body: string,
  useKeepApi: boolean,
): Promise<KeepOrDriveNote> {
  const cleanTitle = title.trim().slice(0, 80) || 'Заметка Minecraft';
  if (useKeepApi) {
    const res = await workspaceFetch(`${KEEP_API}/notes`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        title: cleanTitle,
        body: { text: { text: body } },
      }),
    });
    const created = (await res.json()) as { name: string; title?: string; updateTime?: string };
    return {
      id: created.name,
      title: created.title || cleanTitle,
      body,
      source: 'keep',
      modifiedTime: created.updateTime,
    };
  }

  const folderId = await ensureMinecraftFolder(accessToken);
  const fileName = `${cleanTitle.replace(/[\\/:*?"<>|]/g, '')}.mcnote.txt`;
  const boundary = `mc_note_boundary_${Date.now()}`;
  const metadata = { name: fileName, mimeType: 'text/plain', parents: [folderId] };
  const multipart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: text/plain; charset=UTF-8\r\n\r\n` +
    `${body}\r\n` +
    `--${boundary}--`;
  const res = await workspaceFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,modifiedTime`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipart,
    },
  );
  const f = (await res.json()) as { id: string; name: string; modifiedTime?: string };
  return {
    id: f.id,
    title: cleanTitle,
    body,
    source: 'drive',
    modifiedTime: f.modifiedTime,
  };
}

// ============================================================================
// 8. GOOGLE MEET
// ============================================================================

export interface MeetSpaceInfo {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export interface MeetConferenceRecord {
  name: string;
  startTime: string;
  endTime: string;
}

export async function createMeetSpace(accessToken: string): Promise<MeetSpaceInfo> {
  const res = await workspaceFetch(`${MEET_API}/spaces`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({}),
  });
  const data = (await res.json()) as { name?: string; meetingUri?: string; meetingCode?: string };
  return {
    name: data.name || '',
    meetingUri: data.meetingUri || '',
    meetingCode: data.meetingCode || '',
  };
}

export async function listMeetConferenceRecords(accessToken: string): Promise<MeetConferenceRecord[]> {
  const res = await workspaceFetch(`${MEET_API}/conferenceRecords?pageSize=12`, accessToken);
  const data = (await res.json()) as {
    conferenceRecords?: Array<{ name: string; startTime?: string; endTime?: string }>;
  };
  return (data.conferenceRecords || []).map((r) => ({
    name: r.name,
    startTime: r.startTime || '',
    endTime: r.endTime || '',
  }));
}

// ============================================================================
// 9. GOOGLE CONTACTS (PEOPLE API)
// ============================================================================

export async function listGoogleContacts(accessToken: string, query = ''): Promise<ContactSummary[]> {
  if (query.trim()) {
    const params = new URLSearchParams({
      query: query.trim(),
      readMask: 'names,emailAddresses,phoneNumbers,organizations',
      pageSize: '25',
    });
    const res = await workspaceFetch(`${PEOPLE_API}/people:searchContacts?${params.toString()}`, accessToken);
    const data = (await res.json()) as {
      results?: Array<{ person?: Parameters<typeof formatContactSummary>[0] }>;
    };
    return (data.results || [])
      .map((r) => r.person)
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map(formatContactSummary);
  }
  const params = new URLSearchParams({
    personFields: 'names,emailAddresses,phoneNumbers,organizations',
    pageSize: '30',
    sortOrder: 'FIRST_NAME_ASCENDING',
  });
  const res = await workspaceFetch(`${PEOPLE_API}/people/me/connections?${params.toString()}`, accessToken);
  const data = (await res.json()) as {
    connections?: Array<Parameters<typeof formatContactSummary>[0]>;
  };
  return (data.connections || []).map(formatContactSummary);
}

export async function createGoogleContact(
  accessToken: string,
  input: { givenName: string; email?: string; phone?: string },
): Promise<ContactSummary> {
  const body: Record<string, unknown> = {
    names: [{ givenName: input.givenName.trim().slice(0, 60) }],
  };
  if (input.email?.trim()) body.emailAddresses = [{ value: input.email.trim() }];
  if (input.phone?.trim()) body.phoneNumbers = [{ value: input.phone.trim() }];
  const res = await workspaceFetch(
    `${PEOPLE_API}/people:createContact?personFields=names,emailAddresses,phoneNumbers,organizations`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(body),
    },
  );
  const person = (await res.json()) as Parameters<typeof formatContactSummary>[0];
  return formatContactSummary(person);
}

// ============================================================================
// 10. GOOGLE CLASSROOM API
// ============================================================================

export interface ClassroomCourse {
  id: string;
  name: string;
  section: string;
  room: string;
  courseState: string;
  enrollmentCode: string;
  alternateLink: string;
}

export interface ClassroomAnnouncement {
  id: string;
  courseId: string;
  text: string;
  state: string;
  updateTime: string;
  alternateLink: string;
}

export interface ClassroomCourseWork {
  id: string;
  courseId: string;
  title: string;
  description: string;
  state: string;
  maxPoints?: number;
  dueDateLabel: string;
  alternateLink: string;
}

export interface ClassroomCourseWorkMaterial {
  id: string;
  courseId: string;
  title: string;
  description: string;
  state: string;
  updateTime: string;
  alternateLink: string;
}

export interface ClassroomStudent {
  userId: string;
  fullName: string;
  emailAddress: string;
}

export function sanitizeCourseId(raw: string): string {
  return encodeURIComponent(raw.trim());
}

export function formatClassroomDueDate(dueDate?: {
  year?: number;
  month?: number;
  day?: number;
}): string {
  if (!dueDate || !dueDate.year || !dueDate.month || !dueDate.day) return '';
  const dd = String(dueDate.day).padStart(2, '0');
  const mm = String(dueDate.month).padStart(2, '0');
  return `${dd}.${mm}.${dueDate.year}`;
}

export function buildClassroomAssignmentPayload(input: {
  title: string;
  description: string;
  maxPoints?: number;
  inviteUrl?: string;
}): Record<string, unknown> {
  const cleanTitle = input.title.trim().slice(0, 120);
  if (!cleanTitle) {
    throw new Error('Введите название задания для Google Класса.');
  }
  const body: Record<string, unknown> = {
    title: cleanTitle,
    description: input.description.trim().slice(0, 3000),
    workType: 'ASSIGNMENT',
    state: 'PUBLISHED',
  };
  if (typeof input.maxPoints === 'number' && Number.isFinite(input.maxPoints) && input.maxPoints > 0) {
    body.maxPoints = Math.min(1000, Math.round(input.maxPoints));
  }
  const cleanUrl = input.inviteUrl?.trim();
  if (cleanUrl && /^https?:\/\//i.test(cleanUrl)) {
    body.materials = [{ link: { url: cleanUrl, title: 'Открыть мир Minecraft' } }];
  }
  return body;
}

export async function listClassroomCourses(accessToken: string): Promise<ClassroomCourse[]> {
  const res = await workspaceFetch(`${CLASSROOM_API}/courses?pageSize=25`, accessToken);
  const data = (await res.json()) as {
    courses?: Array<{
      id: string;
      name?: string;
      section?: string;
      room?: string;
      courseState?: string;
      enrollmentCode?: string;
      alternateLink?: string;
    }>;
  };
  return (data.courses || []).map((c) => ({
    id: c.id,
    name: c.name || 'Курс без названия',
    section: c.section || '',
    room: c.room || '',
    courseState: c.courseState || 'ACTIVE',
    enrollmentCode: c.enrollmentCode || '',
    alternateLink: c.alternateLink || 'https://classroom.google.com',
  }));
}

export async function createClassroomCourse(
  accessToken: string,
  input: { name: string; section?: string; descriptionHeading?: string; room?: string },
): Promise<ClassroomCourse> {
  const cleanName = input.name.trim().slice(0, 100);
  if (!cleanName) throw new Error('Введите название курса.');
  const payload: Record<string, unknown> = {
    name: cleanName,
    ownerId: 'me',
  };
  if (input.section?.trim()) payload.section = input.section.trim().slice(0, 80);
  if (input.descriptionHeading?.trim()) payload.descriptionHeading = input.descriptionHeading.trim().slice(0, 120);
  if (input.room?.trim()) payload.room = input.room.trim().slice(0, 60);

  const res = await workspaceFetch(`${CLASSROOM_API}/courses`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
  });
  const c = (await res.json()) as {
    id: string;
    name?: string;
    section?: string;
    room?: string;
    courseState?: string;
    enrollmentCode?: string;
    alternateLink?: string;
  };
  return {
    id: c.id,
    name: c.name || cleanName,
    section: c.section || '',
    room: c.room || '',
    courseState: c.courseState || 'PROVISIONED',
    enrollmentCode: c.enrollmentCode || '',
    alternateLink: c.alternateLink || 'https://classroom.google.com',
  };
}

export async function listCourseAnnouncements(
  accessToken: string,
  courseId: string,
): Promise<ClassroomAnnouncement[]> {
  const safeId = sanitizeCourseId(courseId);
  const res = await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeId}/announcements?pageSize=20`,
    accessToken,
  );
  const data = (await res.json()) as {
    announcements?: Array<{
      id: string;
      courseId?: string;
      text?: string;
      state?: string;
      updateTime?: string;
      alternateLink?: string;
    }>;
  };
  return (data.announcements || []).map((a) => ({
    id: a.id,
    courseId: a.courseId || courseId,
    text: a.text || '',
    state: a.state || 'PUBLISHED',
    updateTime: a.updateTime || '',
    alternateLink: a.alternateLink || '',
  }));
}

export async function createCourseAnnouncement(
  accessToken: string,
  courseId: string,
  text: string,
  inviteUrl?: string,
): Promise<ClassroomAnnouncement> {
  const cleanText = text.trim();
  if (!cleanText) throw new Error('Введите текст объявления.');
  const safeId = sanitizeCourseId(courseId);
  const payload: Record<string, unknown> = {
    text: cleanText.slice(0, 3000),
    state: 'PUBLISHED',
  };
  const cleanUrl = inviteUrl?.trim();
  if (cleanUrl && /^https?:\/\//i.test(cleanUrl)) {
    payload.materials = [{ link: { url: cleanUrl, title: 'Присоединиться к миру Minecraft' } }];
  }
  const res = await workspaceFetch(`${CLASSROOM_API}/courses/${safeId}/announcements`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
  });
  const a = (await res.json()) as {
    id: string;
    text?: string;
    state?: string;
    updateTime?: string;
    alternateLink?: string;
  };
  return {
    id: a.id,
    courseId,
    text: a.text || cleanText,
    state: a.state || 'PUBLISHED',
    updateTime: a.updateTime || '',
    alternateLink: a.alternateLink || '',
  };
}

export async function deleteCourseAnnouncement(
  accessToken: string,
  courseId: string,
  announcementId: string,
): Promise<void> {
  const safeCourse = sanitizeCourseId(courseId);
  const safeAnn = encodeURIComponent(announcementId.trim());
  await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeCourse}/announcements/${safeAnn}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export async function listCourseWork(
  accessToken: string,
  courseId: string,
): Promise<ClassroomCourseWork[]> {
  const safeId = sanitizeCourseId(courseId);
  const res = await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeId}/courseWork?pageSize=20`,
    accessToken,
  );
  const data = (await res.json()) as {
    courseWork?: Array<{
      id: string;
      courseId?: string;
      title?: string;
      description?: string;
      state?: string;
      maxPoints?: number;
      dueDate?: { year?: number; month?: number; day?: number };
      alternateLink?: string;
    }>;
  };
  return (data.courseWork || []).map((w) => ({
    id: w.id,
    courseId: w.courseId || courseId,
    title: w.title || 'Задание без названия',
    description: w.description || '',
    state: w.state || 'PUBLISHED',
    maxPoints: w.maxPoints,
    dueDateLabel: formatClassroomDueDate(w.dueDate),
    alternateLink: w.alternateLink || '',
  }));
}

export async function createCourseWork(
  accessToken: string,
  courseId: string,
  input: { title: string; description: string; maxPoints?: number; inviteUrl?: string },
): Promise<ClassroomCourseWork> {
  const safeId = sanitizeCourseId(courseId);
  const payload = buildClassroomAssignmentPayload(input);
  const res = await workspaceFetch(`${CLASSROOM_API}/courses/${safeId}/courseWork`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
  });
  const w = (await res.json()) as {
    id: string;
    title?: string;
    description?: string;
    state?: string;
    maxPoints?: number;
    alternateLink?: string;
  };
  return {
    id: w.id,
    courseId,
    title: w.title || input.title,
    description: w.description || input.description,
    state: w.state || 'PUBLISHED',
    maxPoints: w.maxPoints,
    dueDateLabel: '',
    alternateLink: w.alternateLink || '',
  };
}

export async function deleteCourseWork(
  accessToken: string,
  courseId: string,
  workId: string,
): Promise<void> {
  const safeCourse = sanitizeCourseId(courseId);
  const safeWork = encodeURIComponent(workId.trim());
  await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeCourse}/courseWork/${safeWork}`,
    accessToken,
    { method: 'DELETE' },
  );
}

export async function listCourseWorkMaterials(
  accessToken: string,
  courseId: string,
): Promise<ClassroomCourseWorkMaterial[]> {
  const safeId = sanitizeCourseId(courseId);
  const res = await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeId}/courseWorkMaterials?pageSize=20`,
    accessToken,
  );
  const data = (await res.json()) as {
    courseWorkMaterial?: Array<{
      id: string;
      courseId?: string;
      title?: string;
      description?: string;
      state?: string;
      updateTime?: string;
      alternateLink?: string;
    }>;
  };
  return (data.courseWorkMaterial || []).map((m) => ({
    id: m.id,
    courseId: m.courseId || courseId,
    title: m.title || 'Материал',
    description: m.description || '',
    state: m.state || 'PUBLISHED',
    updateTime: m.updateTime || '',
    alternateLink: m.alternateLink || '',
  }));
}

export async function createCourseWorkMaterial(
  accessToken: string,
  courseId: string,
  title: string,
  description: string,
  inviteUrl?: string,
): Promise<ClassroomCourseWorkMaterial> {
  const cleanTitle = title.trim().slice(0, 120);
  if (!cleanTitle) throw new Error('Введите название учебного материала.');
  const safeId = sanitizeCourseId(courseId);
  const payload: Record<string, unknown> = {
    title: cleanTitle,
    description: description.trim().slice(0, 3000),
    state: 'PUBLISHED',
  };
  const cleanUrl = inviteUrl?.trim();
  if (cleanUrl && /^https?:\/\//i.test(cleanUrl)) {
    payload.materials = [{ link: { url: cleanUrl, title: 'Ссылка на мир Minecraft' } }];
  }
  const res = await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeId}/courseWorkMaterials`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(payload),
    },
  );
  const m = (await res.json()) as {
    id: string;
    title?: string;
    description?: string;
    state?: string;
    updateTime?: string;
    alternateLink?: string;
  };
  return {
    id: m.id,
    courseId,
    title: m.title || cleanTitle,
    description: m.description || description,
    state: m.state || 'PUBLISHED',
    updateTime: m.updateTime || '',
    alternateLink: m.alternateLink || '',
  };
}

export async function listCourseStudents(
  accessToken: string,
  courseId: string,
): Promise<ClassroomStudent[]> {
  const safeId = sanitizeCourseId(courseId);
  const res = await workspaceFetch(
    `${CLASSROOM_API}/courses/${safeId}/students?pageSize=30`,
    accessToken,
  );
  const data = (await res.json()) as {
    students?: Array<{
      userId: string;
      profile?: {
        name?: { fullName?: string };
        emailAddress?: string;
      };
    }>;
  };
  return (data.students || []).map((s) => ({
    userId: s.userId,
    fullName: s.profile?.name?.fullName || `Ученик #${s.userId.slice(0, 6)}`,
    emailAddress: s.profile?.emailAddress || '',
  }));
}
