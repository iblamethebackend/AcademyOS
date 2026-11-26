import {invitationIdValid} from './invitations';

export function inviteCodeValid(value:unknown):value is string {
 return typeof value==='string'&&/^[0-9]{24}$/.test(value);
}

export function invitationTokenValid(value:unknown):value is string {
 return inviteCodeValid(value)||invitationIdValid(value);
}
