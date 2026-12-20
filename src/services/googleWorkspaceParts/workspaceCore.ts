import type { WorldWaypoint } from '../../game/expansions';
import type { BiomeType } from '../../game/world';
import { tBiome, tDimension } from '../../game/i18n';
import { ensureMinecraftFolder } from '../googleDrive';
import firebaseConfig from '../../../firebase-applet-config.json';

export const DRIVE_API = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
export const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
export const DOCS_API = 'https://docs.googleapis.com/v1';
export const SLIDES_API = 'https://slides.googleapis.com/v1';
export const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
export const CHAT_API = 'https://chat.googleapis.com/v1';
export const FORMS_API = 'https://forms.googleapis.com/v1';
export const KEEP_API = 'https://keep.googleapis.com/v1';
export const MEET_API = 'https://meet.googleapis.com/v2';
export const PEOPLE_API = 'https://people.googleapis.com/v1';
export const CLASSROOM_API = 'https://classroom.googleapis.com/v1';

export const CHAT_CONSOLE_CONFIG_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${firebaseConfig.projectId}`;

export class WorkspaceAuthError extends Error {
  constructor(message = 'Сессия Google Workspace истекла или не выданы права. Войдите через Google снова.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export class ChatAppNotConfiguredError extends Error {
  readonly consoleUrl: string;
  constructor(detail?: string) {
    super(
      detail ||
        'Google Chat API требует аккаунт Google Workspace (Business/Enterprise) и настройку Chat-приложения в Google Cloud Console.',
    );
    this.name = 'ChatAppNotConfiguredError';
    this.consoleUrl = CHAT_CONSOLE_CONFIG_URL;
  }
}

export interface WorkspaceWorldContext {
  seed: string;
  mode: 'survival' | 'creative';
  dimension: 'overworld' | 'nether' | 'end';
  dayCount: number;
  biome: BiomeType;
  x: number;
  y: number;
  z: number;
  blocksMined: number;
  blocksPlaced: number;
  mobsDefeated: number;
  xpLevel: number;
  advancementsUnlocked: number;
  advancementsTotal: number;
  roomId: string;
  inviteUrl: string;
  waypoints: ReadonlyArray<WorldWaypoint>;
}

// --- Pure testable utilities ---

export function sanitizeFormId(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/\/forms\/d\/([a-zA-Z0-9-_]{10,})/);
  if (urlMatch) return encodeURIComponent(urlMatch[1]);
  return encodeURIComponent(trimmed);
}

export function extractDocPlainText(doc: {
  body?: {
    content?: Array<{
      paragraph?: {
        elements?: Array<{ textRun?: { content?: string } }>;
      };
    }>;
  };
}): string {
  const parts: string[] = [];
  const content = doc.body?.content;
  if (!Array.isArray(content)) return '';
  for (const elem of content) {
    const runs = elem.paragraph?.elements;
    if (!Array.isArray(runs)) continue;
    for (const run of runs) {
      if (typeof run.textRun?.content === 'string') {
        parts.push(run.textRun.content);
      }
    }
  }
  return parts.join('').trim();
}

export function extractSlideSummary(presentation: {
  slides?: Array<{
    objectId?: string;
    pageElements?: Array<{
      shape?: {
        text?: {
          textElements?: Array<{ textRun?: { content?: string } }>;
        };
      };
    }>;
  }>;
}): Array<{ index: number; objectId: string; previewText: string }> {
  const slides = presentation.slides ?? [];
  return slides.map((slide, idx) => {
    const snippets: string[] = [];
    for (const el of slide.pageElements ?? []) {
      for (const te of el.shape?.text?.textElements ?? []) {
        const txt = te.textRun?.content?.trim();
        if (txt) snippets.push(txt);
      }
    }
    return {
      index: idx + 1,
      objectId: slide.objectId || `slide_${idx + 1}`,
      previewText: snippets.join(' · ').slice(0, 180) || '(Пустой слайд)',
    };
  });
}

export function buildMinecraftChronicleText(ctx: WorkspaceWorldContext): string {
  const lines = [
    `Хроника мира Minecraft — ${ctx.seed}`,
    `Дата записи: ${new Date().toLocaleString('ru-RU')}`,
    '',
    `Режим игры: ${ctx.mode === 'creative' ? 'Творческий' : 'Выживание'}`,
    `Игровой день: ${ctx.dayCount}`,
    `Измерение: ${tDimension(ctx.dimension)} · Биом: ${tBiome(ctx.biome)}`,
    `Текущие координаты: X ${Math.round(ctx.x)}, Y ${Math.round(ctx.y)}, Z ${Math.round(ctx.z)}`,
    `Статистика: добыто ${ctx.blocksMined} блоков, поставлено ${ctx.blocksPlaced}, побеждено мобов ${ctx.mobsDefeated}, уровень XP ${ctx.xpLevel}, цели ${ctx.advancementsUnlocked}/${ctx.advancementsTotal}`,
    '',
    `Кооперативная комната: ${ctx.roomId}`,
    `Ссылка для друзей: ${ctx.inviteUrl}`,
  ];
  if (ctx.waypoints.length > 0) {
    lines.push('', 'Метки координат:');
    for (const wp of ctx.waypoints.slice(0, 20)) {
      lines.push(`• ${wp.name} — X ${wp.x}, Y ${wp.y}, Z ${wp.z} (${tDimension(wp.dimension)})`);
    }
  }
  return lines.join('\n') + '\n';
}

export function buildCalendarEventPayload(input: {
  summary: string;
  description: string;
  startIso: string;
  durationMinutes?: number;
}): {
  summary: string;
  description: string;
  start: { dateTime: string };
  end: { dateTime: string };
} {
  const startDate = new Date(input.startIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error('Укажите корректную дату и время начала события.');
  }
  const mins = Math.max(15, Math.min(480, input.durationMinutes ?? 60));
  const endDate = new Date(startDate.getTime() + mins * 60_000);
  return {
    summary: input.summary.trim().slice(0, 120) || 'Совместная игра в Minecraft',
    description: input.description.trim().slice(0, 1000),
    start: { dateTime: startDate.toISOString() },
    end: { dateTime: endDate.toISOString() },
  };
}

export function detectChatNotConfiguredError(status: number, message: string): boolean {
  if (status === 404 && /chat app not found|turn on the chat api|configure the app/i.test(message)) {
    return true;
  }
  if (status === 403 && /google workspace|consumer|chat api|not allowed/i.test(message)) {
    return true;
  }
  return false;
}

export interface ContactSummary {
  resourceName: string;
  displayName: string;
  email: string;
  phone: string;
  organization: string;
}

export function formatContactSummary(person: {
  resourceName?: string;
  names?: Array<{ displayName?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
}): ContactSummary {
  return {
    resourceName: person.resourceName || '',
    displayName: person.names?.[0]?.displayName?.trim() || person.emailAddresses?.[0]?.value || 'Без имени',
    email: person.emailAddresses?.[0]?.value?.trim() || '',
    phone: person.phoneNumbers?.[0]?.value?.trim() || '',
    organization: person.organizations?.[0]?.name?.trim() || '',
  };
}

// --- Shared HTTP helper ---

export async function workspaceFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }
  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json.error?.message || '';
    } catch {
      // ignore non-json error body
    }
    if (url.startsWith(CHAT_API) && detectChatNotConfiguredError(res.status, detail)) {
      throw new ChatAppNotConfiguredError(detail);
    }
    if (res.status === 403 && /insufficient|scope|permission/i.test(detail)) {
      throw new WorkspaceAuthError(
        `Недостаточно прав доступа (${detail}). Выйдите и войдите через Google снова, чтобы выдать новые разрешения.`,
      );
    }
    throw new Error(`Ошибка Google API (${res.status})${detail ? `: ${detail}` : ''}`);
  }
  return res;
}

export function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// ============================================================================
// 1. GOOGLE CALENDAR
// ============================================================================

export interface CalendarEventItem {
  id: string;
  summary: string;
  description: string;
  start: string;
  end: string;
  htmlLink?: string;
}

export async function listCalendarEvents(accessToken: string, maxResults = 15): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: new Date().toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(maxResults),
  });
  const res = await workspaceFetch(`${CALENDAR_API}/calendars/primary/events?${params.toString()}`, accessToken);
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      htmlLink?: string;
    }>;
  };
  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Без названия)',
    description: ev.description || '',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  input: { summary: string; description: string; startIso: string; durationMinutes?: number },
): Promise<CalendarEventItem> {
  const payload = buildCalendarEventPayload(input);
  const res = await workspaceFetch(`${CALENDAR_API}/calendars/primary/events`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
  });
  const ev = (await res.json()) as {
    id: string;
    summary?: string;
    description?: string;
    start?: { dateTime?: string };
    end?: { dateTime?: string };
    htmlLink?: string;
  };
  return {
    id: ev.id,
    summary: ev.summary || payload.summary,
    description: ev.description || payload.description,
    start: ev.start?.dateTime || payload.start.dateTime,
    end: ev.end?.dateTime || payload.end.dateTime,
    htmlLink: ev.htmlLink,
  };
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  await workspaceFetch(
    `${CALENDAR_API}/calendars/primary/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

// ============================================================================
// 2. GOOGLE DOCS
// ============================================================================

export interface DriveDocSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listGoogleDocs(accessToken: string, search = ''): Promise<DriveDocSummary[]> {
  const clauses = ["mimeType = 'application/vnd.google-apps.document'", 'trashed = false'];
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

export async function getGoogleDocContent(
  accessToken: string,
  documentId: string,
): Promise<{ documentId: string; title: string; text: string }> {
  const res = await workspaceFetch(`${DOCS_API}/documents/${encodeURIComponent(documentId)}`, accessToken);
  const doc = (await res.json()) as {
    documentId: string;
    title?: string;
    body?: { content?: Array<{ paragraph?: { elements?: Array<{ textRun?: { content?: string } }> } }> };
  };
  return {
    documentId: doc.documentId,
    title: doc.title || 'Документ',
    text: extractDocPlainText(doc),
  };
}

export async function createMinecraftDoc(
  accessToken: string,
  title: string,
  bodyText: string,
): Promise<{ documentId: string; title: string }> {
  const res = await workspaceFetch(`${DOCS_API}/documents`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ title: title.trim().slice(0, 100) || 'Хроника Minecraft' }),
  });
  const created = (await res.json()) as { documentId: string; title?: string };
  if (bodyText.trim()) {
    await workspaceFetch(`${DOCS_API}/documents/${encodeURIComponent(created.documentId)}:batchUpdate`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        requests: [{ insertText: { location: { index: 1 }, text: bodyText } }],
      }),
    });
  }
  return { documentId: created.documentId, title: created.title || title };
}

// ============================================================================
// 3. GOOGLE SLIDES
// ============================================================================

export async function listGoogleSlides(accessToken: string, search = ''): Promise<DriveDocSummary[]> {
  const clauses = ["mimeType = 'application/vnd.google-apps.presentation'", 'trashed = false'];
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

export async function getPresentationOverview(
  accessToken: string,
  presentationId: string,
): Promise<{
  presentationId: string;
  title: string;
  slides: Array<{ index: number; objectId: string; previewText: string }>;
}> {
  const res = await workspaceFetch(
    `${SLIDES_API}/presentations/${encodeURIComponent(presentationId)}`,
    accessToken,
  );
  const pres = (await res.json()) as {
    presentationId: string;
    title?: string;
    slides?: Array<{
      objectId?: string;
      pageElements?: Array<{
        shape?: { text?: { textElements?: Array<{ textRun?: { content?: string } }> } };
      }>;
    }>;
  };
  return {
    presentationId: pres.presentationId,
    title: pres.title || 'Презентация',
    slides: extractSlideSummary(pres),
  };
}

export async function createMinecraftPresentation(
  accessToken: string,
  title: string,
  slideBody: string,
): Promise<{ presentationId: string; title: string }> {
  const res = await workspaceFetch(`${SLIDES_API}/presentations`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ title: title.trim().slice(0, 100) || 'Презентация мира Minecraft' }),
  });
  const created = (await res.json()) as {
    presentationId: string;
    title?: string;
    slides?: Array<{ objectId?: string }>;
  };
  const slideId = `mc_slide_${Date.now()}`;
  const boxId = `mc_box_${Date.now()}`;
  await workspaceFetch(
    `${SLIDES_API}/presentations/${encodeURIComponent(created.presentationId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        requests: [
          { createSlide: { objectId: slideId, slideLayoutReference: { predefinedLayout: 'BLANK' } } },
          {
            createShape: {
              objectId: boxId,
              shapeType: 'TEXT_BOX',
              elementProperties: {
                pageObjectId: slideId,
                size: {
                  width: { magnitude: 620, unit: 'PT' },
                  height: { magnitude: 320, unit: 'PT' },
                },
                transform: {
                  scaleX: 1,
                  scaleY: 1,
                  translateX: 50,
                  translateY: 40,
                  unit: 'PT',
                },
              },
            },
          },
          { insertText: { objectId: boxId, insertionIndex: 0, text: slideBody } },
        ],
      }),
    },
  );
  return { presentationId: created.presentationId, title: created.title || title };
}

// ============================================================================
// 4. GOOGLE TASKS
// ============================================================================

export interface TaskListItem {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes: string;
  status: 'needsAction' | 'completed';
  due?: string;
}

export async function listTaskLists(accessToken: string): Promise<TaskListItem[]> {
  const res = await workspaceFetch(`${TASKS_API}/users/@me/lists?maxResults=20`, accessToken);
  const data = (await res.json()) as { items?: Array<{ id: string; title?: string }> };
  return (data.items || []).map((l) => ({ id: l.id, title: l.title || 'Список задач' }));
}

export async function listTasksInList(accessToken: string, taskListId: string): Promise<GoogleTaskItem[]> {
  const params = new URLSearchParams({ showCompleted: 'true', maxResults: '40' });
  const res = await workspaceFetch(
    `${TASKS_API}/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    accessToken,
  );
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      title?: string;
      notes?: string;
      status?: 'needsAction' | 'completed';
      due?: string;
    }>;
  };
  return (data.items || []).map((t) => ({
    id: t.id,
    title: t.title || '(Без названия)',
    notes: t.notes || '',
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    due: t.due,
  }));
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  input: { title: string; notes?: string },
): Promise<GoogleTaskItem> {
  const res = await workspaceFetch(
    `${TASKS_API}/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        title: input.title.trim().slice(0, 120),
        notes: input.notes?.trim() || '',
      }),
    },
  );
  const t = (await res.json()) as { id: string; title?: string; notes?: string; status?: 'needsAction' | 'completed' };
  return {
    id: t.id,
    title: t.title || input.title,
    notes: t.notes || '',
    status: t.status === 'completed' ? 'completed' : 'needsAction',
  };
}

export async function toggleGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  await workspaceFetch(
    `${TASKS_API}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
        completed: completed ? new Date().toISOString() : null,
      }),
    },
  );
}

export async function deleteGoogleTask(accessToken: string, taskListId: string, taskId: string): Promise<void> {
  await workspaceFetch(
    `${TASKS_API}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' },
  );
}

// ============================================================================
// 5. GOOGLE CHAT
// ============================================================================

export interface ChatSpaceItem {
  name: string;
  displayName: string;
  spaceType: string;
}

export interface ChatMessageItem {
  name: string;
  text: string;
  senderName: string;
  createTime: string;
}

export async function listChatSpaces(accessToken: string): Promise<ChatSpaceItem[]> {
  const res = await workspaceFetch(`${CHAT_API}/spaces?pageSize=25`, accessToken);
  const data = (await res.json()) as {
    spaces?: Array<{ name: string; displayName?: string; spaceType?: string }>;
  };
  return (data.spaces || []).map((s) => ({
    name: s.name,
    displayName: s.displayName || s.name,
    spaceType: s.spaceType || 'SPACE',
  }));
}

export async function listChatMessages(accessToken: string, spaceName: string): Promise<ChatMessageItem[]> {
  const safeSpace = spaceName.replace(/^\/+/, '');
  const res = await workspaceFetch(`${CHAT_API}/${safeSpace}/messages?pageSize=20`, accessToken);
  const data = (await res.json()) as {
    messages?: Array<{
      name: string;
      text?: string;
      sender?: { displayName?: string; name?: string };
      createTime?: string;
    }>;
  };
  return (data.messages || []).map((m) => ({
    name: m.name,
    text: m.text || '',
    senderName: m.sender?.displayName || m.sender?.name || 'Участник',
    createTime: m.createTime || '',
  }));
}

