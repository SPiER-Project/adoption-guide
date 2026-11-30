/**
 * The tool views `toolViews.tsx` builds its map from, each behind its own
 * dynamic import.
 *
 * ⚠️ **A module of its own because of Fast Refresh, not taste.** A `lazy()`
 * result is a component, and a file that holds components and also exports
 * something else (`TOOL_VIEWS`, `isToolViewSlug`) cannot be hot-swapped: an
 * edit reloads the page. `eslint-plugin-react-refresh` 0.5 started counting
 * these wrappers as components and failed `toolViews.tsx` for it. This file
 * exports components only, so both files are refresh boundaries again.
 *
 * ⚠️ Every import here stays DYNAMIC. A static import of a view would pull it,
 * and through `QuestionnaireView` the Questionnaire registry, into whatever
 * imports this file — the entry chunk of both apps (`check:eager-forms`).
 */
import { lazy } from 'react'

export const QuestionnaireView = lazy(() => import('../components/QuestionnaireView').then(m => ({ default: m.QuestionnaireView })))
export const SafetyHandoffView = lazy(() => import('../components/SafetyHandoffView').then(m => ({ default: m.SafetyHandoffView })))
export const CrisisResourcesView = lazy(() => import('../components/CrisisResourcesView').then(m => ({ default: m.CrisisResourcesView })))
export const RiskEpisodeView = lazy(() => import('../components/RiskEpisodeView').then(m => ({ default: m.RiskEpisodeView })))
export const SafetyTaskView = lazy(() => import('../components/SafetyTaskView').then(m => ({ default: m.SafetyTaskView })))
export const DischargePacketView = lazy(() => import('../components/DischargePacketView').then(m => ({ default: m.DischargePacketView })))
export const SafetyReferralView = lazy(() => import('../components/SafetyReferralView').then(m => ({ default: m.SafetyReferralView })))
export const FollowUpAppointmentView = lazy(() => import('../components/FollowUpAppointmentView').then(m => ({ default: m.FollowUpAppointmentView })))
export const SharingConsentView = lazy(() => import('../components/SharingConsentView').then(m => ({ default: m.SharingConsentView })))
export const OutreachAttemptView = lazy(() => import('../components/OutreachAttemptView').then(m => ({ default: m.OutreachAttemptView })))
export const CaringContactView = lazy(() => import('../components/CaringContactView').then(m => ({ default: m.CaringContactView })))
export const LethalMeansCounselingView = lazy(() => import('../components/LethalMeansCounselingView').then(m => ({ default: m.LethalMeansCounselingView })))
