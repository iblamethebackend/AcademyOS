import {admissionSiblingLabels,type AdmissionSiblingStatus} from '@/features/admissions/lib/admission-sibling-priority';
import {Badge} from '@/shared/ui/primitives';

export function SiblingPriorityBadge({status}:{status?:AdmissionSiblingStatus|null}) {
  return status ? <Badge tone="neutral">{admissionSiblingLabels[status]}</Badge> : null;
}
