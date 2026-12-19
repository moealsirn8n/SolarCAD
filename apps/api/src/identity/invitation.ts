import {ForbiddenException} from '@nestjs/common';
import {digest,grant,type Client,type Principal} from './store';

type Manager=Pick<Principal,'owner'|'manage'|'write'|'review'>;
export function authorizeRole(manager:Manager,role:{can_manage:boolean;can_write:boolean;can_review:boolean}){
  if(!manager?.manage||!role||(!manager.owner&&(role.can_manage||role.can_write&&!manager.write||role.can_review&&!manager.review)))
    throw new ForbiddenException('This role requires additional permissions.');
}

export async function checkInvitation(tx:Client,address:string,raw:string){
  // Serialize acceptance with role changes and cancellations for this organization.
  await tx.query(`SELECT org_id FROM organization_profiles WHERE org_id=(
    SELECT org_id FROM workspace_invites WHERE digest=$1 AND email=$2 AND expires>now()) FOR UPDATE`,[digest(raw),address]);
  const i=(await tx.query('SELECT * FROM workspace_invites WHERE digest=$1 AND email=$2 AND expires>now() FOR UPDATE',[digest(raw),address])).rows[0];
  if(!i)throw new ForbiddenException('Invitation invalid, already accepted or for another email');
  const sender=await grant(tx,i.account,i.org_id,i.workspace_id);
  const role=await tx.query(`SELECT r.can_manage,r.can_write,r.can_review FROM workspace_roles r
    JOIN accounts a ON a.id=$3 AND NOT a.disabled
    JOIN subscriptions s ON s.org=r.org_id AND NOT s.suspended
    WHERE r.org_id=$1 AND r.id=$2`,[i.org_id,i.role,i.account]);
  authorizeRole(sender,role.rows[0]);
  return i;
}
