import {admissionSiblingLabels,type AdmissionSiblingStatus} from '@/lib/admission-sibling-priority';
import {Badge} from './ui';

export function SiblingPriorityBadge({status}:{status?:AdmissionSiblingStatus|null}) {
  return status ? <Badge tone="neutral">{admissionSiblingLabels[status]}</Badge> : null;
}
