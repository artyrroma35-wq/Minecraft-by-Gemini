import type { User } from 'firebase/auth';
import type { GoogleServiceId } from '../../firebase';
import type {
  CalendarEventItem, ChatSpaceItem, ClassroomAnnouncement, ClassroomCourse,
  ClassroomCourseWork, GoogleTaskItem, WorkspaceWorldContext,
} from '../../services/googleWorkspace';

export type WorkspaceServiceTab =
  | 'calendar'
  | 'docs'
  | 'slides'
  | 'tasks'
  | 'chat'
  | 'forms'
  | 'keep'
  | 'meet'
  | 'contacts'
  | 'classroom';

export interface GoogleWorkspaceModalProps {
  authUser: User | null;
  serviceTokens: Partial<Record<GoogleServiceId, string>>;
  worldContext: WorkspaceWorldContext;
  onOpenSheets: () => void;
  onOpenGmail: () => void;
  onOpenMaps: () => void;
  onOpenGmailWithRecipient?: (email: string) => void;
  onClose: () => void;
}

export const SERVICE_TABS: ReadonlyArray<{ id: WorkspaceServiceTab; label: string; subtitle: string }> = [
  { id: 'calendar', label: 'Календарь', subtitle: 'Планируйте кооп-сессии и рейды в Google Календаре' },
  { id: 'docs', label: 'Документы', subtitle: 'Создавайте хроники мира и читайте Google Документы' },
  { id: 'slides', label: 'Презентации', subtitle: 'Собирайте презентации построек в Google Презентациях' },
  { id: 'tasks', label: 'Задачи', subtitle: 'Ведите список игровых целей и строек в Google Задачах' },
  { id: 'chat', label: 'Чат', subtitle: 'Общайтесь в пространствах Google Chat и делитесь комнатой' },
  { id: 'forms', label: 'Формы', subtitle: 'Создавайте опросы для игроков и смотрите ответы Google Форм' },
  { id: 'keep', label: 'Keep', subtitle: 'Храните заметки о координатах и рецептах (Keep / Google Диск)' },
  { id: 'meet', label: 'Meet', subtitle: 'Создавайте голосовые и видеозвонки Google Meet для кооператива' },
  { id: 'contacts', label: 'Контакты', subtitle: 'Находите друзей в Google Контактах и добавляйте союзников' },
  { id: 'classroom', label: 'Класс', subtitle: 'Управляйте курсами, объявлениями, заданиями и материалами Google Класса' },
];

export type PendingWorkspaceAction =
  | { kind: 'create_event'; summary: string; description: string; startIso: string; durationMinutes: number }
  | { kind: 'delete_event'; event: CalendarEventItem }
  | { kind: 'create_doc'; title: string; body: string }
  | { kind: 'create_slide'; title: string; body: string }
  | { kind: 'create_task'; taskListId: string; title: string; notes: string }
  | { kind: 'toggle_task'; taskListId: string; task: GoogleTaskItem; nextCompleted: boolean }
  | { kind: 'delete_task'; taskListId: string; task: GoogleTaskItem }
  | { kind: 'send_chat'; space: ChatSpaceItem; text: string }
  | { kind: 'create_form'; title: string; question: string; options: string[] }
  | { kind: 'create_note'; title: string; body: string }
  | { kind: 'create_meet' }
  | { kind: 'create_contact'; givenName: string; email: string; phone: string }
  | { kind: 'create_course'; name: string; section: string; room: string }
  | { kind: 'create_announcement'; course: ClassroomCourse; text: string; attachLink: boolean }
  | { kind: 'delete_announcement'; course: ClassroomCourse; announcement: ClassroomAnnouncement }
  | {
      kind: 'create_coursework';
      course: ClassroomCourse;
      title: string;
      description: string;
      maxPoints: number;
      attachLink: boolean;
    }
  | { kind: 'delete_coursework'; course: ClassroomCourse; work: ClassroomCourseWork }
  | { kind: 'create_material'; course: ClassroomCourse; title: string; description: string; attachLink: boolean };

export function formatDateTimeRu(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function getDefaultLocalDateTime(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

