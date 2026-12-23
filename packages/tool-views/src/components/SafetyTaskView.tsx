import { useMemo, useState } from 'react'
import { LaunchLink } from './LaunchLink'
import { usePatient } from '../context/PatientContext'
import { makeId } from '@spier/core/lib/id'
import {
  buildSafetyTask,
  completeTask,
  findOpenEpisode,
  isTaskOpen,
  isTaskOverdue,
  taskDueDate,
  tasksForEpisode,
  ESCALATION_TRIGGERS,
  SAFETY_TASK_TYPES,
} from '@spier/core/lib/riskEpisode'
import { displayFor } from '@spier/core/lib/codedOption'
import { WorkflowForm, WorkflowField, WorkflowHint, RecordedList } from './WorkflowForm'
import { useRecorder } from '../lib/useRecorder'
import { todayLocalIso, isoDay } from '../lib/dates'
import { Button } from '@spier/ui/Button'

/**
 * TL-039 / TL-040 / TL-041 — open, owned, due-dated safety work (Stage 7).
 *
 * One recorder serves all three tools because they are one FHIR shape
 * differentiated by Task.code: reassessment-due is the review schedule, the
 * care-gap codes are open safety actions, and `escalation` (plus its repeating
 * trigger extension) is the escalation workflow.
 *
 * Overdue is computed from the due date on every render rather than stored, so
 * the list can never disagree with the clock.
 *
 * Saving writes the record to the connected EHR under a SMART launch, and
 * keeps it in the browser otherwise.
 */

export function SafetyTaskView() {
  const { activePatientId, episodes, tasks } = usePatient()

  const openEpisode = useMemo(() => findOpenEpisode(episodes), [episodes])
  const episodeTasks = useMemo(
    () => tasksForEpisode(tasks, openEpisode?.id),
    [tasks, openEpisode],
  )

  const [taskType, setTaskType] = useState(SAFETY_TASK_TYPES[0].code)
  const [dueDate, setDueDate] = useState(todayLocalIso())
  const [owner, setOwner] = useState('')
  const [triggers, setTriggers] = useState<string[]>([])
  const [note, setNote] = useState('')
  const recorder = useRecorder()

  const isEscalation = taskType === 'escalation'

  const draft = useMemo(
    () =>
      buildSafetyTask({
        id: 'task-preview',
        patientId: activePatientId,
        episodeId: openEpisode?.id,
        taskType,
        dueDate: dueDate ? `${dueDate}T23:59:59Z` : undefined,
        owner: owner.trim() || undefined,
        escalationTriggers: isEscalation ? triggers : [],
        note: note.trim() || undefined,
        authoredOn: new Date().toISOString(),
      }),
    [activePatientId, openEpisode, taskType, dueDate, owner, triggers, note, isEscalation],
  )

  function toggleTrigger(code: string) {
    setTriggers(prev => (prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const task = buildSafetyTask({
      id: `task-${makeId()}`,
      patientId: activePatientId,
      episodeId: openEpisode?.id,
      taskType,
      dueDate: dueDate ? `${dueDate}T23:59:59Z` : undefined,
      owner: owner.trim() || undefined,
      escalationTriggers: isEscalation ? triggers : [],
      note: note.trim() || undefined,
      authoredOn: new Date().toISOString(),
    })
    recorder.record(`${displayFor(SAFETY_TASK_TYPES, taskType)} recorded.`, [task], () => {
      setNote('')
      setTriggers([])
    })
  }

  return (
    <WorkflowForm
      title="Safety Work: reassessment, care gaps, escalation"
      lede={
        <>
          Puts a piece of safety work on the chart under{' '}
          <strong>Track Risk Over Time</strong>: a reassessment coming due, a care gap to close,
          or an escalation. It lands in the same work queue the risk registry reads.
        </>
      }
      fhirNote={
        <>
          Writes a <strong>Task</strong>. One shape serves all three tools and{' '}
          <code>code</code> says which: reassessment-due is the review schedule, the care-gap codes
          are open safety actions, and <code>escalation</code> plus its repeating trigger extension
          is the escalation workflow. Overdue is computed from the due date on every render rather
          than stored, so the list cannot disagree with the clock.
        </>
      }
      draft={draft}
      draftTitle="Live FHIR Task"
      recorder={recorder}
      reads={['episodes', 'tasks']}
      recorded={
        <>
          {episodeTasks.length > 0 && (
            <RecordedList title="Open work on this episode">
              {episodeTasks.map(t => {
                const overdue = isTaskOverdue(t)
                const due = taskDueDate(t)
                const label = (t as { code?: { text?: string } }).code?.text ?? 'Safety task'
                return (
                  <li key={t.id}>
                    {label}
                    {due ? `, due ${isoDay(due)}` : ', no due date'}
                    {overdue ? ' · OVERDUE' : ''}
                    {!isTaskOpen(t) ? ' · completed' : ''}
                    {isTaskOpen(t) && (
                      <>
                        {' '}
                        <Button
                          size="sm"
                          onClick={() => recorder.record('Task marked complete.', [completeTask(t)])}
                        >
                          Mark complete
                        </Button>
                      </>
                    )}
                  </li>
                )
              })}
            </RecordedList>
          )}
        </>
      }
    >
      {!openEpisode && (
        <WorkflowHint>
          No open episode. The task will be recorded without an episode link. Open one from{' '}
          <LaunchLink slug="risk-episode">Suicide-Risk Episode</LaunchLink> first so it rolls
          up into the registry work queue.
        </WorkflowHint>
      )}

      <form className="workflow-form" onSubmit={handleSubmit}>
        <WorkflowField label="What needs doing">
          <select className="workflow-input" value={taskType} onChange={e => setTaskType(e.target.value)}>
            {SAFETY_TASK_TYPES.map(t => (
              <option key={t.code} value={t.code}>{t.display}</option>
            ))}
          </select>
        </WorkflowField>

        <WorkflowField label="Due date">
          <input
            type="date"
            className="workflow-input"
            value={dueDate}
            onChange={e => setDueDate(e.target.value)}
          />
        </WorkflowField>

        <WorkflowField label="Owner" optional="person or team">
          <input
            type="text"
            className="workflow-input"
            placeholder="e.g. Care manager, J. Rivera"
            value={owner}
            onChange={e => setOwner(e.target.value)}
          />
        </WorkflowField>

        {isEscalation && (
          <fieldset className="workflow-field">
            <legend className="workflow-field-label">
              Escalation triggers <span className="workflow-field-optional">(several may apply)</span>
            </legend>
            {ESCALATION_TRIGGERS.map(t => (
              <label key={t.code}>
                <input
                  type="checkbox"
                  checked={triggers.includes(t.code)}
                  onChange={() => toggleTrigger(t.code)}
                />{' '}
                {t.display}
              </label>
            ))}
          </fieldset>
        )}

        <WorkflowField label="Notes" optional="optional">
          <textarea
            className="workflow-input workflow-textarea"
            rows={3}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
        </WorkflowField>

        <Button type="submit">Record task</Button>
      </form>

    </WorkflowForm>
  )
}
