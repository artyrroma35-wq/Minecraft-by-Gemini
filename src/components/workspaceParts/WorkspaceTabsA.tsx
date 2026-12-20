import { buildMinecraftChronicleText, getGoogleDocContent, getPresentationOverview, listChatMessages, listTasksInList } from '../../services/googleWorkspace';
import { sanitizeExternalUrl } from '../../utils/safeUrl';
import { CHAT_CONSOLE_CONFIG_URL, type CalendarEventItem, type ChatMessageItem, type ChatSpaceItem, type DriveDocSummary, type GoogleTaskItem, type TaskListItem } from '../../services/googleWorkspace';
import { formatDateTimeRu } from './workspaceTypes';

export function WorkspaceTabsA({ ctx }: { ctx: any }) {
  const {
    accessToken, activeTab, busyAction, chatMessages, chatSpaces, chatText, docTitleInput, docsList, eventDuration, eventStartLocal, eventTitle, events, handleApiError, loading, newTaskTitle, notes, openedDoc, openedPres, selectedSpace, selectedTaskListId, setChatMessages, setChatText, setDocTitleInput, setEventDuration, setEventStartLocal, setEventTitle, setNewTaskTitle, setOpenedDoc, setOpenedPres, setPendingConfirm, setSelectedSpace, setSelectedTaskListId, setSlideTitleInput, setTasks, slideTitleInput, slidesList, taskLists, tasks, worldContext,
  } = ctx;
  return (
    <>
            {/* ================= 1. GOOGLE CALENDAR ================= */}
            {activeTab === 'calendar' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
                  <div className="font-pixel text-xs text-[#60a5fa]">Запланировать игру в Google Календаре</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={eventTitle}
                      onChange={(e) => setEventTitle(e.target.value)}
                      placeholder="Название события..."
                      aria-label="Название события"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="datetime-local"
                      value={eventStartLocal}
                      onChange={(e) => setEventStartLocal(e.target.value)}
                      aria-label="Дата и время начала"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <div className="flex gap-1.5">
                      <select
                        value={eventDuration}
                        onChange={(e) => setEventDuration(Number(e.target.value))}
                        aria-label="Длительность"
                        className="bg-[#111318] border border-white/20 px-2 py-1.5 text-xs text-white flex-1"
                      >
                        <option value={30}>30 мин</option>
                        <option value={60}>1 час</option>
                        <option value={120}>2 часа</option>
                      </select>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setPendingConfirm({
                            kind: 'create_event',
                            summary: eventTitle,
                            description: `Сид: ${worldContext.seed}\nКомната: ${worldContext.roomId}\nСсылка: ${worldContext.inviteUrl}`,
                            startIso: new Date(eventStartLocal).toISOString(),
                            durationMinutes: eventDuration,
                          })
                        }
                        className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                      >
                        Создать
                      </button>
                    </div>
                  </div>
                </div>

                <div className="max-h-[260px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {loading && events.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8]">Загрузка событий...</div>
                  ) : events.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      Ближайших событий не найдено.
                    </div>
                  ) : (
                    events.map((ev: any) => (
                      <div
                        key={ev.id}
                        className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">{ev.summary}</div>
                          <div className="text-[10px] text-[#94a3b8]">
                            {formatDateTimeRu(ev.start)} — {formatDateTimeRu(ev.end)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingConfirm({ kind: 'delete_event', event: ev })}
                          className="mc-btn px-2.5 py-1 font-pixel text-[10px] text-[#fca5a5] cursor-pointer shrink-0"
                        >
                          Удалить
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 2. GOOGLE DOCS ================= */}
            {activeTab === 'docs' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={docTitleInput}
                    onChange={(e) => setDocTitleInput(e.target.value)}
                    placeholder="Название Google Документа..."
                    aria-label="Название Google Документа"
                    className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      setPendingConfirm({
                        kind: 'create_doc',
                        title: docTitleInput,
                        body: buildMinecraftChronicleText(worldContext),
                      })
                    }
                    className="mc-btn-primary px-3.5 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                  >
                    Создать хронику мира
                  </button>
                </div>

                {openedDoc && (
                  <div className="bg-[#141821] border border-[#60a5fa]/60 p-3">
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="font-pixel text-xs text-[#93c5fd]">{openedDoc.title}</span>
                      <button
                        type="button"
                        onClick={() => setOpenedDoc(null)}
                        className="mc-btn px-2 py-0.5 font-pixel text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs text-[#e2e8f0] max-h-[150px] overflow-y-auto">
                      {openedDoc.text || '(Пустой документ)'}
                    </pre>
                  </div>
                )}

                <div className="max-h-[240px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {docsList.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка документов...' : 'Документы не найдены. Создайте хронику мира выше.'}
                    </div>
                  ) : (
                    docsList.map((doc: any) => (
                      <div
                        key={doc.id}
                        className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-white truncate">{doc.name}</div>
                          <div className="text-[10px] text-[#94a3b8]">Изм.: {formatDateTimeRu(doc.modifiedTime)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void getGoogleDocContent(accessToken, doc.id)
                              .then((res: any) => setOpenedDoc({ title: res.title, text: res.text }))
                              .catch(handleApiError)
                          }
                          className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer shrink-0"
                        >
                          Читать
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 3. GOOGLE SLIDES ================= */}
            {activeTab === 'slides' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={slideTitleInput}
                    onChange={(e) => setSlideTitleInput(e.target.value)}
                    placeholder="Название презентации..."
                    aria-label="Название презентации"
                    className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      setPendingConfirm({
                        kind: 'create_slide',
                        title: slideTitleInput,
                        body: buildMinecraftChronicleText(worldContext),
                      })
                    }
                    className="mc-btn-primary px-3.5 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                  >
                    Создать презентацию мира
                  </button>
                </div>

                {openedPres && (
                  <div className="bg-[#141821] border border-[#f59e0b]/60 p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-pixel text-xs text-[#fde047]">
                        {openedPres.title} (слайдов: {openedPres.slides.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenedPres(null)}
                        className="mc-btn px-2 py-0.5 font-pixel text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-[150px] overflow-y-auto">
                      {openedPres.slides.map((s: any) => (
                        <div key={s.objectId} className="bg-[#1e2433] px-2.5 py-1.5 text-xs text-[#e2e8f0]">
                          <strong className="text-[#fde047]">Слайд {s.index}:</strong> {s.previewText}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="max-h-[240px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {slidesList.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка презентаций...' : 'Презентации не найдены.'}
                    </div>
                  ) : (
                    slidesList.map((pres: any) => (
                      <div
                        key={pres.id}
                        className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-white truncate">{pres.name}</div>
                          <div className="text-[10px] text-[#94a3b8]">Изм.: {formatDateTimeRu(pres.modifiedTime)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void getPresentationOverview(accessToken, pres.id)
                              .then((res: any) => setOpenedPres({ title: res.title, slides: res.slides }))
                              .catch(handleApiError)
                          }
                          className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer shrink-0"
                        >
                          Слайды
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 4. GOOGLE TASKS ================= */}
            {activeTab === 'tasks' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-pixel text-xs text-[#38bdf8]">Список целей Google Задач</span>
                    {taskLists.length > 0 && (
                      <select
                        value={selectedTaskListId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedTaskListId(id);
                          void listTasksInList(accessToken, id).then(setTasks).catch(handleApiError);
                        }}
                        aria-label="Список задач"
                        className="bg-[#111318] border border-white/20 px-2 py-1 text-xs text-white"
                      >
                        {taskLists.map((l: any) => (
                          <option key={l.id} value={l.id}>
                            {l.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Новая цель (напр. Построить ферму пшеницы)..."
                      aria-label="Новая задача"
                      className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!selectedTaskListId || !newTaskTitle.trim() || busyAction !== null}
                      onClick={() =>
                        setPendingConfirm({
                          kind: 'create_task',
                          taskListId: selectedTaskListId,
                          title: newTaskTitle.trim(),
                          notes: `Мир Minecraft: ${worldContext.seed} (X ${Math.round(worldContext.x)}, Y ${Math.round(worldContext.y)}, Z ${Math.round(worldContext.z)})`,
                        })
                      }
                      className="mc-btn-primary px-3.5 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      + Добавить задачу
                    </button>
                  </div>
                </div>

                <div className="max-h-[250px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {tasks.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка задач...' : 'Список задач пуст.'}
                    </div>
                  ) : (
                    tasks.map((task: any) => {
                      const done = task.status === 'completed';
                      return (
                        <div
                          key={task.id}
                          className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs ${done ? 'line-through text-[#94a3b8]' : 'text-white'}`}>
                              {task.title}
                            </div>
                            {task.notes && <div className="text-[10px] text-[#94a3b8] truncate">{task.notes}</div>}
                          </div>
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  kind: 'toggle_task',
                                  taskListId: selectedTaskListId,
                                  task,
                                  nextCompleted: !done,
                                })
                              }
                              className="mc-btn px-2 py-1 font-pixel text-[10px] cursor-pointer"
                            >
                              {done ? 'Вернуть' : 'Готово'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  kind: 'delete_task',
                                  taskListId: selectedTaskListId,
                                  task,
                                })
                              }
                              className="mc-btn px-2 py-1 font-pixel text-[10px] text-[#fca5a5] cursor-pointer"
                            >
                              Удалить
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ================= 5. GOOGLE CHAT ================= */}
            {activeTab === 'chat' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#1e293b]/70 border border-white/15 px-3 py-2 text-[11px] text-[#cbd5e1]">
                  Google Chat API поддерживает аккаунты Google Workspace (Business/Enterprise) с настроенным Chat-приложением в{' '}
                  <a href={CHAT_CONSOLE_CONFIG_URL} target="_blank" rel="noopener noreferrer" className="underline text-[#38bdf8]">
                    Google Cloud Console
                  </a>
                  .
                </div>

                {chatSpaces.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedSpace?.name || ''}
                        onChange={(e) => {
                          const found = chatSpaces.find((s: any) => s.name === e.target.value) ?? null;
                          setSelectedSpace(found);
                          if (found) {
                            void listChatMessages(accessToken, found.name)
                              .then(setChatMessages)
                              .catch(handleApiError);
                          }
                        }}
                        aria-label="Пространство Google Chat"
                        className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                      >
                        {chatSpaces.map((s: any) => (
                          <option key={s.name} value={s.name}>
                            {s.displayName} ({s.spaceType})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Сообщение в Google Chat..."
                        aria-label="Сообщение в Google Chat"
                        className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={!selectedSpace || !chatText.trim()}
                        onClick={() =>
                          selectedSpace &&
                          setPendingConfirm({ kind: 'send_chat', space: selectedSpace, text: chatText })
                        }
                        className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer"
                      >
                        Отправить
                      </button>
                    </div>

                    <div className="max-h-[200px] overflow-y-auto flex flex-col gap-1.5">
                      {chatMessages.map((m: any) => (
                        <div key={m.name} className="bg-[#1a1d24] border border-white/10 px-3 py-1.5 text-xs">
                          <span className="text-[#4ade80] font-semibold">{m.senderName}: </span>
                          <span className="text-[#e2e8f0]">{m.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

    </>
  );
}
