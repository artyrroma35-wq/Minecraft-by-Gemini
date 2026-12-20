import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearServiceAccessToken,
  GOOGLE_SERVICE_LABELS,
  signInToGoogleService,
  type GoogleServiceId,
} from '../firebase';
import { sanitizeExternalUrl } from '../utils/safeUrl';
import {
  buildMinecraftChronicleText,
  CHAT_CONSOLE_CONFIG_URL,
  ChatAppNotConfiguredError,
  createCalendarEvent,
  createClassroomCourse,
  createCourseAnnouncement,
  createCourseWork,
  createCourseWorkMaterial,
  createGoogleContact,
  createGoogleTask,
  createMeetSpace,
  createMinecraftDoc,
  createMinecraftNote,
  createMinecraftPollForm,
  createMinecraftPresentation,
  deleteCalendarEvent,
  deleteCourseAnnouncement,
  deleteCourseWork,
  deleteGoogleTask,
  getGoogleDocContent,
  getGoogleForm,
  getPresentationOverview,
  listCalendarEvents,
  listChatMessages,
  listChatSpaces,
  listClassroomCourses,
  listCourseAnnouncements,
  listCourseStudents,
  listCourseWork,
  listCourseWorkMaterials,
  listFormResponses,
  listGoogleContacts,
  listGoogleDocs,
  listGoogleForms,
  listGoogleSlides,
  listMeetConferenceRecords,
  listMinecraftNotes,
  listTaskLists,
  listTasksInList,
  sendChatMessage,
  toggleGoogleTaskStatus,
  WorkspaceAuthError,
  type CalendarEventItem,
  type ChatMessageItem,
  type ChatSpaceItem,
  type ClassroomAnnouncement,
  type ClassroomCourse,
  type ClassroomCourseWork,
  type ClassroomCourseWorkMaterial,
  type ClassroomStudent,
  type ContactSummary,
  type DriveDocSummary,
  type FormDetail,
  type FormResponseSummary,
  type GoogleTaskItem,
  type KeepOrDriveNote,
  type MeetConferenceRecord,
  type MeetSpaceInfo,
  type TaskListItem,
  type WorkspaceWorldContext,
} from '../services/googleWorkspace';
import { GoogleSignInButton } from './GoogleSignInButton';

import { WorkspaceTabsA } from './workspaceParts/WorkspaceTabsA';
import { WorkspaceTabsB } from './workspaceParts/WorkspaceTabsB';
import {
  formatDateTimeRu,
  getDefaultLocalDateTime,
  SERVICE_TABS,
  type GoogleWorkspaceModalProps,
  type PendingWorkspaceAction,
  type WorkspaceServiceTab,
} from './workspaceParts/workspaceTypes';
export type { WorkspaceServiceTab };

export function GoogleWorkspaceModal({
  authUser,
  serviceTokens,
  worldContext,
  onOpenSheets,
  onOpenGmail,
  onOpenMaps,
  onOpenGmailWithRecipient,
  onClose,
}: GoogleWorkspaceModalProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceServiceTab>('calendar');
  const accessToken = serviceTokens[activeTab] ?? null;
  const activeServiceLabel = GOOGLE_SERVICE_LABELS[activeTab];
  const [signingIn, setSigningIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [chatSetupRequired, setChatSetupRequired] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingWorkspaceAction | null>(null);

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [eventTitle, setEventTitle] = useState(`Кооп Minecraft · ${worldContext.roomId}`);
  const [eventStartLocal, setEventStartLocal] = useState(getDefaultLocalDateTime);
  const [eventDuration, setEventDuration] = useState(60);

  // Docs state
  const [docsList, setDocsList] = useState<DriveDocSummary[]>([]);
  const [docTitleInput, setDocTitleInput] = useState(`Хроника мира ${worldContext.seed}`);
  const [openedDoc, setOpenedDoc] = useState<{ title: string; text: string } | null>(null);

  // Slides state
  const [slidesList, setSlidesList] = useState<DriveDocSummary[]>([]);
  const [slideTitleInput, setSlideTitleInput] = useState(`Презентация мира ${worldContext.seed}`);
  const [openedPres, setOpenedPres] = useState<{
    title: string;
    slides: Array<{ index: number; objectId: string; previewText: string }>;
  } | null>(null);

  // Tasks state
  const [taskLists, setTaskLists] = useState<TaskListItem[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<ChatSpaceItem[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<ChatSpaceItem | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatText, setChatText] = useState(
    `Заходите в Minecraft! Комната: ${worldContext.roomId} · ${worldContext.inviteUrl}`,
  );

  // Forms state
  const [formsList, setFormsList] = useState<DriveDocSummary[]>([]);
  const [formTitleInput, setFormTitleInput] = useState(`Опрос Minecraft (${worldContext.seed})`);
  const [formQuestionInput, setFormQuestionInput] = useState('Какая цель на следующую сессию?');
  const [formOptionsInput, setFormOptionsInput] = useState('Поход в Незер, Стройка базы, Дракон Энда');
  const [openedForm, setOpenedForm] = useState<FormDetail | null>(null);
  const [formResponses, setFormResponses] = useState<FormResponseSummary[]>([]);

  // Keep / Notes state
  const [notes, setNotes] = useState<KeepOrDriveNote[]>([]);
  const [keepApiAvailable, setKeepApiAvailable] = useState(false);
  const [noteTitleInput, setNoteTitleInput] = useState(`Заметка · День ${worldContext.dayCount}`);
  const [noteBodyInput, setNoteBodyInput] = useState(
    `Координаты: X ${Math.round(worldContext.x)}, Y ${Math.round(worldContext.y)}, Z ${Math.round(worldContext.z)} (${worldContext.seed})`,
  );

  // Meet state
  const [createdMeet, setCreatedMeet] = useState<MeetSpaceInfo | null>(null);
  const [meetRecords, setMeetRecords] = useState<MeetConferenceRecord[]>([]);
  const [copiedMeetUrl, setCopiedMeetUrl] = useState(false);

  // Contacts state
  const [contacts, setContacts] = useState<ContactSummary[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');

  // Classroom state
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [classroomSubTab, setClassroomSubTab] = useState<'announcements' | 'coursework' | 'materials' | 'students'>('announcements');
  const [announcements, setAnnouncements] = useState<ClassroomAnnouncement[]>([]);
  const [courseWorkList, setCourseWorkList] = useState<ClassroomCourseWork[]>([]);
  const [materialsList, setMaterialsList] = useState<ClassroomCourseWorkMaterial[]>([]);
  const [studentsList, setStudentsList] = useState<ClassroomStudent[]>([]);
  const [newCourseName, setNewCourseName] = useState(`Minecraft Класс · ${worldContext.seed}`);
  const [newCourseSection, setNewCourseSection] = useState('Кооперативное выживание');
  const [announcementText, setAnnouncementText] = useState(
    `Подключайтесь к нашему уроку в Minecraft! Сид: ${worldContext.seed}, комната: ${worldContext.roomId}`,
  );
  const [assignmentTitle, setAssignmentTitle] = useState(`Постройка базы · День ${worldContext.dayCount}`);
  const [assignmentDesc, setAssignmentDesc] = useState(
    `Исследуйте мир (${worldContext.seed}), найдите ресурсы и постройте убежище возле координат X ${Math.round(worldContext.x)}, Z ${Math.round(worldContext.z)}.`,
  );
  const [assignmentPoints, setAssignmentPoints] = useState(100);
  const [materialTitle, setMaterialTitle] = useState(`Хроника и гайд мира ${worldContext.seed}`);
  const [showNewCourseForm, setShowNewCourseForm] = useState(false);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof WorkspaceAuthError) {
        clearServiceAccessToken(activeTab);
        setErrorMessage(err.message);
        return;
      }
      if (err instanceof ChatAppNotConfiguredError) {
        setChatSetupRequired(true);
        setErrorMessage(err.message);
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg || `Ошибка обращения к сервису ${GOOGLE_SERVICE_LABELS[activeTab]}.`);
    },
    [activeTab],
  );

  const loadActiveTabData = useCallback(
    async (token: string, tab: WorkspaceServiceTab) => {
      setLoading(true);
      setErrorMessage(null);
      setChatSetupRequired(false);
      try {
        if (tab === 'calendar') {
          setEvents(await listCalendarEvents(token));
        } else if (tab === 'docs') {
          setDocsList(await listGoogleDocs(token));
        } else if (tab === 'slides') {
          setSlidesList(await listGoogleSlides(token));
        } else if (tab === 'tasks') {
          const lists = await listTaskLists(token);
          setTaskLists(lists);
          const listId = selectedTaskListId && lists.some((l) => l.id === selectedTaskListId)
            ? selectedTaskListId
            : lists[0]?.id || '';
          setSelectedTaskListId(listId);
          if (listId) {
            setTasks(await listTasksInList(token, listId));
          } else {
            setTasks([]);
          }
        } else if (tab === 'chat') {
          const spaces = await listChatSpaces(token);
          setChatSpaces(spaces);
          if (spaces.length > 0) {
            const target = selectedSpace && spaces.some((s) => s.name === selectedSpace.name)
              ? selectedSpace
              : spaces[0];
            setSelectedSpace(target);
            setChatMessages(await listChatMessages(token, target.name));
          } else {
            setSelectedSpace(null);
            setChatMessages([]);
          }
        } else if (tab === 'forms') {
          setFormsList(await listGoogleForms(token));
        } else if (tab === 'keep') {
          const res = await listMinecraftNotes(token);
          setNotes(res.notes);
          setKeepApiAvailable(res.keepApiAvailable);
        } else if (tab === 'meet') {
          setMeetRecords(await listMeetConferenceRecords(token));
        } else if (tab === 'contacts') {
          setContacts(await listGoogleContacts(token, contactSearch));
        } else if (tab === 'classroom') {
          const list = await listClassroomCourses(token);
          setCourses(list);
          const targetId =
            selectedCourseId && list.some((c) => c.id === selectedCourseId)
              ? selectedCourseId
              : list[0]?.id || '';
          setSelectedCourseId(targetId);
          if (targetId) {
            const [anns, works, mats, studs] = await Promise.all([
              listCourseAnnouncements(token, targetId).catch(() => []),
              listCourseWork(token, targetId).catch(() => []),
              listCourseWorkMaterials(token, targetId).catch(() => []),
              listCourseStudents(token, targetId).catch(() => []),
            ]);
            setAnnouncements(anns);
            setCourseWorkList(works);
            setMaterialsList(mats);
            setStudentsList(studs);
          } else {
            setAnnouncements([]);
            setCourseWorkList([]);
            setMaterialsList([]);
            setStudentsList([]);
          }
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoading(false);
      }
    },
    [contactSearch, handleApiError, selectedCourseId, selectedSpace, selectedTaskListId],
  );

  useEffect(() => {
    if (accessToken) {
      void loadActiveTabData(accessToken, activeTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, activeTab]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await signInToGoogleService(activeTab);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMessage(
          `Не удалось войти в ${GOOGLE_SERVICE_LABELS[activeTab]}. Разрешите всплывающие окна и попробуйте снова.`,
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleDisconnectService = () => {
    clearServiceAccessToken(activeTab);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const copyTextSafe = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('input');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedMeetUrl(true);
    window.setTimeout(() => setCopiedMeetUrl(false), 2200);
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !accessToken) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setBusyAction(action.kind);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (action.kind === 'create_event') {
        const created = await createCalendarEvent(accessToken, action);
        setStatusMessage(`Событие «${created.summary}» добавлено в Google Календарь!`);
        await loadActiveTabData(accessToken, 'calendar');
      } else if (action.kind === 'delete_event') {
        await deleteCalendarEvent(accessToken, action.event.id);
        setStatusMessage(`Событие «${action.event.summary}» удалено из Google Календаря.`);
        await loadActiveTabData(accessToken, 'calendar');
      } else if (action.kind === 'create_doc') {
        const created = await createMinecraftDoc(accessToken, action.title, action.body);
        setStatusMessage(`Google Документ «${created.title}» создан!`);
        await loadActiveTabData(accessToken, 'docs');
      } else if (action.kind === 'create_slide') {
        const created = await createMinecraftPresentation(accessToken, action.title, action.body);
        setStatusMessage(`Презентация «${created.title}» создана в Google Презентациях!`);
        await loadActiveTabData(accessToken, 'slides');
      } else if (action.kind === 'create_task') {
        const created = await createGoogleTask(accessToken, action.taskListId, {
          title: action.title,
          notes: action.notes,
        });
        setNewTaskTitle('');
        setStatusMessage(`Задача «${created.title}» добавлена в Google Задачи!`);
        setTasks(await listTasksInList(accessToken, action.taskListId));
      } else if (action.kind === 'toggle_task') {
        await toggleGoogleTaskStatus(accessToken, action.taskListId, action.task.id, action.nextCompleted);
        setStatusMessage(
          action.nextCompleted
            ? `Задача «${action.task.title}» отмечена выполненной!`
            : `Задача «${action.task.title}» возвращена в работу.`,
        );
        setTasks(await listTasksInList(accessToken, action.taskListId));
      } else if (action.kind === 'delete_task') {
        await deleteGoogleTask(accessToken, action.taskListId, action.task.id);
        setStatusMessage(`Задача «${action.task.title}» удалена.`);
        setTasks(await listTasksInList(accessToken, action.taskListId));
      } else if (action.kind === 'send_chat') {
        await sendChatMessage(accessToken, action.space.name, action.text);
        setStatusMessage(`Сообщение отправлено в «${action.space.displayName}»!`);
        setChatMessages(await listChatMessages(accessToken, action.space.name));
      } else if (action.kind === 'create_form') {
        const created = await createMinecraftPollForm(accessToken, action.title, action.question, action.options);
        setOpenedForm(created);
        setFormResponses([]);
        setStatusMessage(`Google Форма «${created.title}» создана!`);
        await loadActiveTabData(accessToken, 'forms');
      } else if (action.kind === 'create_note') {
        const created = await createMinecraftNote(accessToken, action.title, action.body, keepApiAvailable);
        setStatusMessage(
          created.source === 'keep'
            ? `Заметка «${created.title}» сохранена в Google Keep!`
            : `Заметка «${created.title}» сохранена в Google Диске («Minecraft Миры»)!`,
        );
        await loadActiveTabData(accessToken, 'keep');
      } else if (action.kind === 'create_meet') {
        const space = await createMeetSpace(accessToken);
        setCreatedMeet(space);
        setStatusMessage(`Комната Google Meet создана: ${space.meetingCode || space.meetingUri}`);
      } else if (action.kind === 'create_contact') {
        const created = await createGoogleContact(accessToken, {
          givenName: action.givenName,
          email: action.email,
          phone: action.phone,
        });
        setNewContactName('');
        setNewContactEmail('');
        setNewContactPhone('');
        setStatusMessage(`Контакт «${created.displayName}» добавлен в Google Контакты!`);
        await loadActiveTabData(accessToken, 'contacts');
      } else if (action.kind === 'create_course') {
        const created = await createClassroomCourse(accessToken, {
          name: action.name,
          section: action.section,
          room: action.room,
        });
        setShowNewCourseForm(false);
        setSelectedCourseId(created.id);
        setStatusMessage(`Курс «${created.name}» создан в Google Классе!`);
        await loadActiveTabData(accessToken, 'classroom');
      } else if (action.kind === 'create_announcement') {
        await createCourseAnnouncement(
          accessToken,
          action.course.id,
          action.text,
          action.attachLink ? worldContext.inviteUrl : undefined,
        );
        setStatusMessage(`Объявление опубликовано в курсе «${action.course.name}»!`);
        setAnnouncements(await listCourseAnnouncements(accessToken, action.course.id));
      } else if (action.kind === 'delete_announcement') {
        await deleteCourseAnnouncement(accessToken, action.course.id, action.announcement.id);
        setStatusMessage('Объявление удалено из курса.');
        setAnnouncements(await listCourseAnnouncements(accessToken, action.course.id));
      } else if (action.kind === 'create_coursework') {
        const created = await createCourseWork(accessToken, action.course.id, {
          title: action.title,
          description: action.description,
          maxPoints: action.maxPoints,
          inviteUrl: action.attachLink ? worldContext.inviteUrl : undefined,
        });
        setStatusMessage(`Задание «${created.title}» опубликовано в Google Классе!`);
        setCourseWorkList(await listCourseWork(accessToken, action.course.id));
      } else if (action.kind === 'delete_coursework') {
        await deleteCourseWork(accessToken, action.course.id, action.work.id);
        setStatusMessage(`Задание «${action.work.title}» удалено из курса.`);
        setCourseWorkList(await listCourseWork(accessToken, action.course.id));
      } else if (action.kind === 'create_material') {
        const created = await createCourseWorkMaterial(
          accessToken,
          action.course.id,
          action.title,
          action.description,
          action.attachLink ? worldContext.inviteUrl : undefined,
        );
        setStatusMessage(`Материал «${created.title}» добавлен в курс «${action.course.name}»!`);
        setMaterialsList(await listCourseWorkMaterials(accessToken, action.course.id));
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const activeMeta = SERVICE_TABS.find((t) => t.id === activeTab) ?? SERVICE_TABS[0];

  const tabsCtx = {
    accessToken, activeTab, announcementText, announcements, assignmentDesc, assignmentPoints, assignmentTitle, busyAction, chatMessages, chatSpaces, chatText, classroomSubTab, contactSearch, contacts, copiedMeetUrl, copyTextSafe, courseWorkList, courses, createdMeet, docTitleInput, docsList, eventDuration, eventStartLocal, eventTitle, events, formOptionsInput, formQuestionInput, formResponses, formTitleInput, formsList, handleApiError, keepApiAvailable, loadActiveTabData, loading, materialTitle, materialsList, meetRecords, newContactEmail, newContactName, newContactPhone, newCourseName, newCourseSection, newTaskTitle, noteBodyInput, noteTitleInput, notes, onOpenGmailWithRecipient, openedDoc, openedForm, openedPres, selectedCourseId, selectedSpace, selectedTaskListId, setAnnouncementText, setAnnouncements, setAssignmentDesc, setAssignmentPoints, setAssignmentTitle, setChatMessages, setChatText, setClassroomSubTab, setContactSearch, setCourseWorkList, setDocTitleInput, setEventDuration, setEventStartLocal, setEventTitle, setFormOptionsInput, setFormQuestionInput, setFormResponses, setFormTitleInput, setLoading, setMaterialTitle, setMaterialsList, setNewContactEmail, setNewContactName, setNewContactPhone, setNewCourseName, setNewCourseSection, setNewTaskTitle, setNoteBodyInput, setNoteTitleInput, setOpenedDoc, setOpenedForm, setOpenedPres, setPendingConfirm, setSelectedCourseId, setSelectedSpace, setSelectedTaskListId, setShowNewCourseForm, setSlideTitleInput, setStudentsList, setTasks, showNewCourseForm, slideTitleInput, slidesList, studentsList, taskLists, tasks, worldContext,
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pendingConfirm) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Интеграции Google"
    >
      <div
        className="mc-panel-dark relative w-full max-w-[980px] max-h-[92vh] overflow-y-auto p-4 sm:p-5 text-white"
        data-testid="workspace-modal"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-black/40 pb-3 mb-3 gap-2">
          <div>
            <h2 className="font-pixel text-base sm:text-lg text-[#f8fafc] mc-text-shadow">
              Интеграции · Сервисы Google
            </h2>
            <p className="text-[11px] text-[#cbd5e1]">{activeMeta.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mc-btn px-3 py-1.5 font-pixel text-xs cursor-pointer shrink-0"
          >
            Закрыть
          </button>
        </div>

        {/* Top 3 Dedicated Full-View Google Apps */}
        <div className="grid grid-cols-3 gap-1.5 mb-1.5">
          <button
            type="button"
            data-testid="ws-tab-sheets"
            onClick={onOpenSheets}
            className="mc-btn inline-flex items-center justify-center gap-1.5 py-1.5 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
          >
            {serviceTokens.sheets && <span className="w-1.5 h-1.5 bg-[#4ade80] shrink-0" />}
            Таблицы
          </button>
          <button
            type="button"
            data-testid="ws-tab-gmail"
            onClick={onOpenGmail}
            className="mc-btn inline-flex items-center justify-center gap-1.5 py-1.5 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
          >
            {serviceTokens.gmail && <span className="w-1.5 h-1.5 bg-[#4ade80] shrink-0" />}
            Gmail
          </button>
          <button
            type="button"
            data-testid="ws-tab-maps"
            onClick={onOpenMaps}
            className="mc-btn inline-flex items-center justify-center gap-1.5 py-1.5 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
          >
            <span className="w-1.5 h-1.5 bg-[#38bdf8] shrink-0" />
            Google Карты
          </button>
        </div>

        {/* 10 Inline Workspace Services (2x5 Balanced Grid) */}
        <div
          className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 mb-3"
          role="tablist"
          aria-label="Интеграции Google"
        >
          {SERVICE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              data-testid={`ws-tab-${tab.id}`}
              onClick={() => {
                setActiveTab(tab.id);
                setErrorMessage(null);
                setStatusMessage(null);
              }}
              className={`${
                activeTab === tab.id ? 'mc-btn-primary' : 'mc-btn'
              } inline-flex items-center justify-center gap-1.5 py-1.5 px-2 font-pixel text-[10px] cursor-pointer whitespace-nowrap`}
            >
              {serviceTokens[tab.id] && <span className="w-1.5 h-1.5 bg-[#4ade80] shrink-0" />}
              {tab.label}
            </button>
          ))}
        </div>

        {errorMessage && (
          <div className="mb-3 bg-[#7f1d1d]/80 border-2 border-[#ef4444] px-3 py-2 text-xs text-[#fecaca] break-words">
            <div>{errorMessage}</div>
            {chatSetupRequired && (
              <div className="mt-1.5 text-[11px] text-[#fde68a]">
                Для Google Chat нужен аккаунт Google Workspace (Business/Enterprise) и включённая конфигурация Chat App в Google Cloud Console:{' '}
                <a
                  href={CHAT_CONSOLE_CONFIG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-white"
                >
                  Открыть настройки Chat API
                </a>
              </div>
            )}
          </div>
        )}

        {statusMessage && (
          <div className="mb-3 bg-[#14532d]/80 border-2 border-[#22c55e] px-3 py-2 text-xs text-[#dcfce7]">
            {statusMessage}
          </div>
        )}

        {!accessToken ? (
          <div className="bg-[#1e293b]/90 border-2 border-[#60a5fa]/60 p-5 flex flex-col items-center gap-3.5 text-center">
            <div className="font-pixel text-xs text-[#93c5fd]">{activeServiceLabel}</div>
            <div className="text-xs text-[#e2e8f0] leading-relaxed max-w-[540px]">
              Для «{activeServiceLabel}» используется отдельный вход. Запрашиваются только разрешения этого сервиса — без подключения остальных сервисов Google.
            </div>
            <GoogleSignInButton
              testId="workspace-google-signin-btn"
              label={`Войти в ${activeServiceLabel}`}
              loading={signingIn}
              onClick={() => void handleGoogleSignIn()}
            />
          </div>
        ) : (
          <>
            {/* Connected Service Bar */}
            <div className="mb-3 bg-[#1e293b]/80 border border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 bg-[#22c55e] shrink-0" />
                <span className="text-[#e2e8f0] truncate">
                  {activeServiceLabel}: <strong className="text-white">{authUser?.email || authUser?.displayName || 'Подключено'}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadActiveTabData(accessToken, activeTab)}
                  className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                >
                  {loading ? '...' : 'Обновить'}
                </button>
                <button
                  type="button"
                  data-testid="workspace-disconnect-service-btn"
                  onClick={handleDisconnectService}
                  className="text-[11px] text-[#94a3b8] hover:text-white underline cursor-pointer"
                >
                  Отключить
                </button>
              </div>
            </div>

            <WorkspaceTabsA ctx={tabsCtx} />
            <WorkspaceTabsB ctx={tabsCtx} />
          </>
        )}

        {/* Mandatory Explicit Confirmation Modal before ANY mutating/destructive Workspace action */}
        {pendingConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="Подтверждение действия Google Workspace"
            data-testid="workspace-confirm-dialog"
          >
            <div className="mc-panel-dark w-full max-w-[450px] p-4 border-2 border-[#f59e0b] text-white">
              <h3 className="font-pixel text-sm text-[#fde047] mb-2">Подтвердите действие</h3>
              <p className="text-xs text-[#e2e8f0] leading-relaxed mb-4 break-words">
                {pendingConfirm.kind === 'create_event' &&
                  `Создать событие «${pendingConfirm.summary}» в вашем Google Календаре?`}
                {pendingConfirm.kind === 'delete_event' &&
                  `Удалить событие «${pendingConfirm.event.summary}» из вашего Google Календаря?`}
                {pendingConfirm.kind === 'create_doc' &&
                  `Создать Google Документ «${pendingConfirm.title}» с хроникой текущего мира?`}
                {pendingConfirm.kind === 'create_slide' &&
                  `Создать презентацию «${pendingConfirm.title}» в Google Презентациях?`}
                {pendingConfirm.kind === 'create_task' &&
                  `Добавить задачу «${pendingConfirm.title}» в Google Задачи?`}
                {pendingConfirm.kind === 'toggle_task' &&
                  `Изменить статус задачи «${pendingConfirm.task.title}» в Google Задачах?`}
                {pendingConfirm.kind === 'delete_task' &&
                  `Удалить задачу «${pendingConfirm.task.title}» из Google Задач?`}
                {pendingConfirm.kind === 'send_chat' &&
                  `Отправить сообщение в Google Chat («${pendingConfirm.space.displayName}»)?`}
                {pendingConfirm.kind === 'create_form' &&
                  `Создать новую Google Форму «${pendingConfirm.title}»?`}
                {pendingConfirm.kind === 'create_note' &&
                  `Сохранить заметку «${pendingConfirm.title}» в ${keepApiAvailable ? 'Google Keep' : 'Google Диск'}?`}
                {pendingConfirm.kind === 'create_meet' &&
                  'Создать новую комнату видеосвязи Google Meet от имени вашего аккаунта?'}
                {pendingConfirm.kind === 'create_contact' &&
                  `Добавить контакт «${pendingConfirm.givenName}» в ваши Google Контакты?`}
                {pendingConfirm.kind === 'create_course' &&
                  `Создать новый курс «${pendingConfirm.name}» в Google Классе?`}
                {pendingConfirm.kind === 'create_announcement' &&
                  `Опубликовать объявление в курсе Google Класса «${pendingConfirm.course.name}»?`}
                {pendingConfirm.kind === 'delete_announcement' &&
                  `Удалить это объявление из курса «${pendingConfirm.course.name}»?`}
                {pendingConfirm.kind === 'create_coursework' &&
                  `Создать задание «${pendingConfirm.title}» в курсе «${pendingConfirm.course.name}»?`}
                {pendingConfirm.kind === 'delete_coursework' &&
                  `Удалить задание «${pendingConfirm.work.title}» из курса «${pendingConfirm.course.name}»?`}
                {pendingConfirm.kind === 'create_material' &&
                  `Добавить учебный материал «${pendingConfirm.title}» в курс «${pendingConfirm.course.name}»?`}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="mc-btn px-3 py-1.5 font-pixel text-xs cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  data-testid="workspace-confirm-accept-btn"
                  onClick={() => void executeConfirmedAction()}
                  className="mc-btn-primary px-3.5 py-1.5 font-pixel text-xs cursor-pointer"
                >
                  Подтвердить
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
