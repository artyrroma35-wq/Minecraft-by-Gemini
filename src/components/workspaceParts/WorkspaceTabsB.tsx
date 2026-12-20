import { buildMinecraftChronicleText, getGoogleForm, listCourseAnnouncements, listCourseStudents, listCourseWork, listCourseWorkMaterials, listFormResponses } from '../../services/googleWorkspace';
import { sanitizeExternalUrl } from '../../utils/safeUrl';
import { type ClassroomCourse, type ClassroomCourseWork, type ClassroomCourseWorkMaterial, type ClassroomStudent, type ContactSummary, type DriveDocSummary, type FormDetail, type FormResponseSummary, type KeepOrDriveNote, type MeetConferenceRecord, type MeetSpaceInfo } from '../../services/googleWorkspace';
import { formatDateTimeRu } from './workspaceTypes';

export function WorkspaceTabsB({ ctx }: { ctx: any }) {
  const {
    accessToken, activeTab, announcementText, announcements, assignmentDesc, assignmentPoints, assignmentTitle, busyAction, classroomSubTab, contactSearch, contacts, copiedMeetUrl, copyTextSafe, courseWorkList, courses, createdMeet, formOptionsInput, formQuestionInput, formResponses, formTitleInput, formsList, handleApiError, keepApiAvailable, loadActiveTabData, loading, materialTitle, materialsList, meetRecords, newContactEmail, newContactName, newContactPhone, newCourseName, newCourseSection, noteBodyInput, noteTitleInput, notes, onOpenGmailWithRecipient, openedForm, selectedCourseId, setAnnouncementText, setAnnouncements, setAssignmentDesc, setAssignmentPoints, setAssignmentTitle, setClassroomSubTab, setContactSearch, setCourseWorkList, setFormOptionsInput, setFormQuestionInput, setFormResponses, setFormTitleInput, setLoading, setMaterialTitle, setMaterialsList, setNewContactEmail, setNewContactName, setNewContactPhone, setNewCourseName, setNewCourseSection, setNoteBodyInput, setNoteTitleInput, setOpenedForm, setPendingConfirm, setSelectedCourseId, setShowNewCourseForm, setStudentsList, showNewCourseForm, studentsList, worldContext,
  } = ctx;
  return (
    <>
            {/* ================= 6. GOOGLE FORMS ================= */}
            {activeTab === 'forms' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
                  <div className="font-pixel text-xs text-[#c084fc]">Создать опрос в Google Формах</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={formTitleInput}
                      onChange={(e) => setFormTitleInput(e.target.value)}
                      placeholder="Название формы..."
                      aria-label="Название формы"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={formQuestionInput}
                      onChange={(e) => setFormQuestionInput(e.target.value)}
                      placeholder="Вопрос..."
                      aria-label="Вопрос формы"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={formOptionsInput}
                      onChange={(e) => setFormOptionsInput(e.target.value)}
                      placeholder="Варианты через запятую..."
                      aria-label="Варианты ответа"
                      className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingConfirm({
                          kind: 'create_form',
                          title: formTitleInput,
                          question: formQuestionInput,
                          options: formOptionsInput.split(',').map((s: any) => s.trim()).filter(Boolean),
                        })
                      }
                      className="mc-btn-primary px-3.5 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                    >
                      Создать форму
                    </button>
                  </div>
                </div>

                {openedForm && (
                  <div className="bg-[#141821] border border-[#c084fc]/60 p-3 flex flex-col gap-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <strong className="text-[#e9d5ff]">{openedForm.title}</strong>
                      <button
                        type="button"
                        onClick={() => setOpenedForm(null)}
                        className="mc-btn px-2 py-0.5 font-pixel text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="text-[11px] text-[#94a3b8]">
                      Вопросов: {openedForm.questions.length} · Ответов: {formResponses.length}
                    </div>
                    <div className="text-[11px] text-[#38bdf8] break-all">
                      Ссылка для прохождения: {openedForm.responderUri}
                    </div>
                  </div>
                )}

                <div className="max-h-[210px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {formsList.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка форм...' : 'Формы не найдены.'}
                    </div>
                  ) : (
                    formsList.map((f: any) => (
                      <div
                        key={f.id}
                        className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-white truncate">{f.name}</div>
                          <div className="text-[10px] text-[#94a3b8]">Изм.: {formatDateTimeRu(f.modifiedTime)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void Promise.all([
                              getGoogleForm(accessToken, f.id),
                              listFormResponses(accessToken, f.id),
                            ])
                              .then(([detail, responses]) => {
                                setOpenedForm(detail);
                                setFormResponses(responses);
                              })
                              .catch(handleApiError)
                          }
                          className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer shrink-0"
                        >
                          Ответы
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 7. GOOGLE KEEP / NOTES ================= */}
            {activeTab === 'keep' && (
              <div className="flex flex-col gap-3">
                {!keepApiAvailable && (
                  <div className="bg-[#1e293b]/70 border border-[#f59e0b]/40 px-3 py-2 text-[11px] text-[#fde68a]">
                    Примечание: официальный Google Keep API доступен только корпоративным аккаунтам Google Workspace с делегированием домена. Для личных @gmail.com заметки автоматически синхронизируются с вашей папкой «Minecraft Миры» в Google Диске!
                  </div>
                )}

                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
                  <input
                    type="text"
                    value={noteTitleInput}
                    onChange={(e) => setNoteTitleInput(e.target.value)}
                    placeholder="Заголовок заметки..."
                    aria-label="Заголовок заметки"
                    className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                  />
                  <textarea
                    value={noteBodyInput}
                    onChange={(e) => setNoteBodyInput(e.target.value)}
                    rows={3}
                    placeholder="Текст заметки (координаты, рецепты, идеи построек)..."
                    aria-label="Текст заметки"
                    className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingConfirm({
                          kind: 'create_note',
                          title: noteTitleInput,
                          body: noteBodyInput,
                        })
                      }
                      className="mc-btn-primary px-3.5 py-1.5 font-pixel text-[10px] cursor-pointer"
                    >
                      Сохранить заметку
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-1">
                  {notes.length === 0 ? (
                    <div className="col-span-full text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка заметок...' : 'Заметок пока нет.'}
                    </div>
                  ) : (
                    notes.map((n: any) => (
                      <div key={n.id} className="bg-[#2a2515] border border-[#eab308]/50 p-2.5 flex flex-col gap-1">
                        <div className="font-pixel text-[11px] text-[#fde047] truncate">{n.title}</div>
                        <div className="text-xs text-[#fef9c3] whitespace-pre-wrap break-words line-clamp-4">
                          {n.body}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 8. GOOGLE MEET ================= */}
            {activeTab === 'meet' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-pixel text-xs text-[#2dd4bf]">Голосовая комната Google Meet</div>
                    <div className="text-[11px] text-[#cbd5e1]">
                      Создайте мгновенную встречу Google Meet для голосового общения во время кооператива
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => setPendingConfirm({ kind: 'create_meet' })}
                    className="mc-btn-primary px-3.5 py-2 font-pixel text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    + Создать Meet
                  </button>
                </div>

                {createdMeet && (
                  <div className="bg-[#134e4a]/50 border-2 border-[#2dd4bf] p-3 flex flex-col gap-2">
                    <div className="font-pixel text-xs text-[#99f6e4]">
                      Комната готова · Код: {createdMeet.meetingCode || 'Meet'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="flex-1 bg-[#0f172a] px-2.5 py-1.5 text-xs text-[#5eead4] break-all">
                        {createdMeet.meetingUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyTextSafe(createdMeet.meetingUri)}
                        className="mc-btn px-3 py-1.5 font-pixel text-[10px] cursor-pointer"
                      >
                        {copiedMeetUrl ? 'Скопировано!' : 'Копировать'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="max-h-[220px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  <div className="text-[11px] text-[#94a3b8]">История конференций Google Meet:</div>
                  {meetRecords.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка истории встреч...' : 'Завершённых встреч пока нет.'}
                    </div>
                  ) : (
                    meetRecords.map((rec: any) => (
                      <div key={rec.name} className="bg-[#1a1d24] border border-white/10 px-3 py-2 text-xs">
                        <div className="text-white truncate">{rec.name}</div>
                        <div className="text-[10px] text-[#94a3b8]">
                          Начало: {formatDateTimeRu(rec.startTime)} · Конец: {formatDateTimeRu(rec.endTime)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 9. GOOGLE CONTACTS ================= */}
            {activeTab === 'contacts' && (
              <div className="flex flex-col gap-3">
                <div className="bg-[#23262e] border-2 border-black/60 p-3 flex flex-col gap-2">
                  <div className="font-pixel text-xs text-[#60a5fa]">Добавить союзника в Google Контакты</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="Имя..."
                      aria-label="Имя контакта"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="email"
                      value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="Email..."
                      aria-label="Email контакта"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="tel"
                      value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="Телефон..."
                      aria-label="Телефон контакта"
                      className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!newContactName.trim() || busyAction !== null}
                      onClick={() =>
                        setPendingConfirm({
                          kind: 'create_contact',
                          givenName: newContactName.trim(),
                          email: newContactEmail.trim(),
                          phone: newContactPhone.trim(),
                        })
                      }
                      className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                    >
                      + Добавить
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadActiveTabData(accessToken, 'contacts');
                    }}
                    placeholder="Поиск контактов по имени или email..."
                    aria-label="Поиск контактов"
                    className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void loadActiveTabData(accessToken, 'contacts')}
                    className="mc-btn px-3 py-1.5 font-pixel text-[10px] cursor-pointer"
                  >
                    Найти
                  </button>
                </div>

                <div className="max-h-[210px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                  {contacts.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading ? 'Загрузка контактов...' : 'Контакты не найдены.'}
                    </div>
                  ) : (
                    contacts.map((c: any, idx: number) => (
                      <div
                        key={c.resourceName || idx}
                        className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">{c.displayName}</div>
                          <div className="text-[10px] text-[#94a3b8] truncate">
                            {[c.email, c.phone, c.organization].filter(Boolean).join(' · ') || 'Нет доп. данных'}
                          </div>
                        </div>
                        {c.email && onOpenGmailWithRecipient && (
                          <button
                            type="button"
                            onClick={() => onOpenGmailWithRecipient(c.email)}
                            className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer shrink-0"
                          >
                            Пригласить
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ================= 10. GOOGLE CLASSROOM ================= */}
            {activeTab === 'classroom' && (() => {
              const selectedCourse = courses.find((c: any) => c.id === selectedCourseId) || null;
              return (
                <div className="flex flex-col gap-3">
                  {/* Course selector + Create course toggle */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedCourseId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedCourseId(nextId);
                        if (nextId && accessToken) {
                          setLoading(true);
                          void Promise.all([
                            listCourseAnnouncements(accessToken, nextId).catch(() => []),
                            listCourseWork(accessToken, nextId).catch(() => []),
                            listCourseWorkMaterials(accessToken, nextId).catch(() => []),
                            listCourseStudents(accessToken, nextId).catch(() => []),
                          ])
                            .then(([anns, works, mats, studs]) => {
                              setAnnouncements(anns);
                              setCourseWorkList(works);
                              setMaterialsList(mats);
                              setStudentsList(studs);
                            })
                            .catch(handleApiError)
                            .finally(() => setLoading(false));
                        }
                      }}
                      aria-label="Выбрать курс Google Класса"
                      className="flex-1 min-w-[200px] bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                    >
                      {courses.length === 0 ? (
                        <option value="">Курсов Google Класса не найдено</option>
                      ) : (
                        courses.map((c: any) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {c.section ? ` — ${c.section}` : ''} ({c.courseState})
                          </option>
                        ))
                      )}
                    </select>

                    {selectedCourse?.enrollmentCode && (
                      <span className="bg-[#1e293b] border border-[#38bdf8]/40 px-2.5 py-1 text-[11px] text-[#7dd3fc] font-mono-num">
                        Код: {selectedCourse.enrollmentCode}
                      </span>
                    )}

                    {(() => {
                      const safeCourseUrl = sanitizeExternalUrl(selectedCourse?.alternateLink, ['google.com']);
                      return safeCourseUrl ? (
                        <a
                          href={safeCourseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mc-btn px-2.5 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                        >
                          Открыть класс
                        </a>
                      ) : null;
                    })()}

                    <button
                      type="button"
                      onClick={() => setShowNewCourseForm((v: boolean) => !v)}
                      className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap"
                    >
                      {showNewCourseForm ? 'Скрыть форму' : '+ Новый курс'}
                    </button>
                  </div>

                  {/* Create Course Inline Card */}
                  {showNewCourseForm && (
                    <div className="bg-[#23262e] border-2 border-[#22c55e]/50 p-3 flex flex-col gap-2">
                      <div className="font-pixel text-xs text-[#4ade80]">Создать новый курс в Google Классе</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={newCourseName}
                          onChange={(e) => setNewCourseName(e.target.value)}
                          placeholder="Название курса..."
                          aria-label="Название курса"
                          className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={newCourseSection}
                          onChange={(e) => setNewCourseSection(e.target.value)}
                          placeholder="Раздел / группа..."
                          aria-label="Раздел курса"
                          className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={!newCourseName.trim() || busyAction !== null}
                          onClick={() =>
                            setPendingConfirm({
                              kind: 'create_course',
                              name: newCourseName.trim(),
                              section: newCourseSection.trim(),
                              room: worldContext.roomId,
                            })
                          }
                          className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer disabled:opacity-60"
                        >
                          Создать курс
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Selected Course Sub-Tabs */}
                  {selectedCourse ? (
                    <>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            ['announcements', `Объявления (${announcements.length})`],
                            ['coursework', `Задания (${courseWorkList.length})`],
                            ['materials', `Материалы (${materialsList.length})`],
                            ['students', `Ученики (${studentsList.length})`],
                          ] as const
                        ).map(([sub, label]) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => setClassroomSubTab(sub)}
                            className={`${
                              classroomSubTab === sub ? 'mc-btn-primary' : 'mc-btn'
                            } py-1.5 px-2 font-pixel text-[10px] cursor-pointer truncate`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {classroomSubTab === 'announcements' && (
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={announcementText}
                              onChange={(e) => setAnnouncementText(e.target.value)}
                              placeholder="Текст объявления для курса..."
                              aria-label="Текст объявления"
                              className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              disabled={!announcementText.trim() || busyAction !== null}
                              onClick={() =>
                                setPendingConfirm({
                                  kind: 'create_announcement',
                                  course: selectedCourse,
                                  text: announcementText.trim(),
                                  attachLink: true,
                                })
                              }
                              className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                            >
                              Опубликовать
                            </button>
                          </div>
                          <div className="max-h-[190px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                            {announcements.length === 0 ? (
                              <div className="text-center py-4 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                                Объявлений в этом курсе пока нет.
                              </div>
                            ) : (
                              announcements.map((a: any) => (
                                <div
                                  key={a.id}
                                  className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-start justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs text-white whitespace-pre-wrap break-words">{a.text}</div>
                                    <div className="text-[10px] text-[#94a3b8] mt-0.5">
                                      {formatDateTimeRu(a.updateTime)}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingConfirm({
                                        kind: 'delete_announcement',
                                        course: selectedCourse,
                                        announcement: a,
                                      })
                                    }
                                    className="mc-btn px-2 py-1 font-pixel text-[10px] text-[#fca5a5] cursor-pointer shrink-0"
                                  >
                                    Удалить
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {classroomSubTab === 'coursework' && (
                        <div className="flex flex-col gap-2">
                          <div className="bg-[#23262e] border border-white/10 p-2.5 flex flex-col gap-2">
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                              <input
                                type="text"
                                value={assignmentTitle}
                                onChange={(e) => setAssignmentTitle(e.target.value)}
                                placeholder="Название задания..."
                                aria-label="Название задания"
                                className="sm:col-span-2 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                              />
                              <input
                                type="number"
                                min={1}
                                max={1000}
                                value={assignmentPoints}
                                onChange={(e) => setAssignmentPoints(Number(e.target.value) || 100)}
                                aria-label="Макс. баллов"
                                className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                              />
                              <button
                                type="button"
                                disabled={!assignmentTitle.trim() || busyAction !== null}
                                onClick={() =>
                                  setPendingConfirm({
                                    kind: 'create_coursework',
                                    course: selectedCourse,
                                    title: assignmentTitle.trim(),
                                    description: assignmentDesc.trim(),
                                    maxPoints: assignmentPoints,
                                    attachLink: true,
                                  })
                                }
                                className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                              >
                                + Задание
                              </button>
                            </div>
                            <input
                              type="text"
                              value={assignmentDesc}
                              onChange={(e) => setAssignmentDesc(e.target.value)}
                              placeholder="Инструкции к заданию..."
                              aria-label="Описание задания"
                              className="bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>

                          <div className="max-h-[160px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                            {courseWorkList.length === 0 ? (
                              <div className="text-center py-4 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                                Заданий в этом курсе пока нет.
                              </div>
                            ) : (
                              courseWorkList.map((w: any) => (
                                <div
                                  key={w.id}
                                  className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-white truncate">{w.title}</div>
                                    <div className="text-[10px] text-[#94a3b8] truncate">
                                      {[
                                        w.maxPoints ? `${w.maxPoints} б.` : '',
                                        w.dueDateLabel ? `Срок: ${w.dueDateLabel}` : '',
                                        w.description,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || 'Без описания'}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {(() => {
                                      const safeWorkUrl = sanitizeExternalUrl(w.alternateLink, ['google.com']);
                                      return safeWorkUrl ? (
                                        <a
                                          href={safeWorkUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="mc-btn px-2 py-1 font-pixel text-[10px]"
                                        >
                                          Открыть
                                        </a>
                                      ) : null;
                                    })()}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingConfirm({
                                          kind: 'delete_coursework',
                                          course: selectedCourse,
                                          work: w,
                                        })
                                      }
                                      className="mc-btn px-2 py-1 font-pixel text-[10px] text-[#fca5a5] cursor-pointer"
                                    >
                                      Удалить
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {classroomSubTab === 'materials' && (
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={materialTitle}
                              onChange={(e) => setMaterialTitle(e.target.value)}
                              placeholder="Название учебного материала..."
                              aria-label="Название материала"
                              className="flex-1 bg-[#111318] border border-white/20 px-2.5 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              disabled={!materialTitle.trim() || busyAction !== null}
                              onClick={() =>
                                setPendingConfirm({
                                  kind: 'create_material',
                                  course: selectedCourse,
                                  title: materialTitle.trim(),
                                  description: buildMinecraftChronicleText(worldContext),
                                  attachLink: true,
                                })
                              }
                              className="mc-btn-primary px-3 py-1.5 font-pixel text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                            >
                              Добавить хронику
                            </button>
                          </div>
                          <div className="max-h-[190px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                            {materialsList.length === 0 ? (
                              <div className="text-center py-4 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                                Учебных материалов пока нет.
                              </div>
                            ) : (
                              materialsList.map((m: any) => (
                                <div
                                  key={m.id}
                                  className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-white truncate">{m.title}</div>
                                    <div className="text-[10px] text-[#94a3b8] truncate">
                                      {m.description || formatDateTimeRu(m.updateTime)}
                                    </div>
                                  </div>
                                  {(() => {
                                    const safeMatUrl = sanitizeExternalUrl(m.alternateLink, ['google.com']);
                                    return safeMatUrl ? (
                                      <a
                                        href={safeMatUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mc-btn px-2 py-1 font-pixel text-[10px] shrink-0"
                                      >
                                        Открыть
                                      </a>
                                    ) : null;
                                  })()}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {classroomSubTab === 'students' && (
                        <div className="max-h-[220px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                          {studentsList.length === 0 ? (
                            <div className="text-center py-5 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                              Список учеников пуст или доступен только преподавателю курса.
                            </div>
                          ) : (
                            studentsList.map((st: any) => (
                              <div
                                key={st.userId}
                                className="bg-[#1a1d24] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white truncate">{st.fullName}</div>
                                  <div className="text-[10px] text-[#94a3b8] truncate">
                                    {st.emailAddress || `ID: ${st.userId}`}
                                  </div>
                                </div>
                                {st.emailAddress && onOpenGmailWithRecipient && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenGmailWithRecipient(st.emailAddress)}
                                    className="mc-btn px-2.5 py-1 font-pixel text-[10px] cursor-pointer shrink-0"
                                  >
                                    Написать
                                  </button>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-center py-6 text-xs text-[#94a3b8] bg-[#161920] border border-white/10">
                      {loading
                        ? 'Загрузка курсов Google Класса...'
                        : 'У вас пока нет курсов Google Класса. Нажмите «+ Новый курс», чтобы создать учебный мир Minecraft.'}
                    </div>
                  )}
                </div>
              );
            })()}
    </>
  );
}
