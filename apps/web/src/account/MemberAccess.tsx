import {Modal} from './Billing';
import './member-access.css';

export type Role={id:string;name:string;can_manage:boolean;can_write:boolean;can_review:boolean};
export type Member={id:string;email:string;role:string};
export type AccessChange={member:Member;next?:Role};
export const rightsOf=(role:Role)=>({
  'View designs':true,'Edit designs':role.can_write,
  'Review and approve':role.can_review||role.can_manage&&role.can_write,
  'Manage members':role.can_manage
});

export function RoleSummary({roles,members}:{roles:Role[];members:Member[]}){
  const permissions=Object.keys(rightsOf(roles[0])) as (keyof ReturnType<typeof rightsOf>)[];
  return <details className="card team-access">
    <summary>Workspace permissions · {roles.length} roles</summary>
    <p>Counts exclude the organization owner. Roles that manage members and edit designs also have review access.</p>
    <div className="team-roles" tabIndex={0} role="region" aria-label="Workspace role permissions">
      <table><thead><tr><th>Role</th><th>Members</th>{permissions.map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{roles.map(r=><tr key={r.id}><th scope="row">{r.name}</th><td>{members.filter(m=>m.role===r.id).length}</td>
        {permissions.map(k=><td key={k}>{rightsOf(r)[k]?'Yes':'No'}</td>)}</tr>)}</tbody></table>
    </div>
  </details>;
}

export function ConfirmAccess({current,change,workspace,cancel,apply}:{
  current:Role;change:AccessChange;workspace:string;cancel:()=>void;apply:()=>void;
}){
  const {member,next}=change;
  const before=rightsOf(current),after=next&&rightsOf(next);
  return <Modal title={next?'Change workspace role':'Remove workspace access'} close={cancel}>
    <p><strong>{member.email}</strong> · {workspace}</p>
    <p>{current.name} → {next?.name??'No access'}</p>
    <ul className="team-diff">{(Object.keys(before) as (keyof typeof before)[]).map(k=>{
      const has=!!after?.[k];
      return <li key={k}>{k}<b>{before[k]===has?has?'Retained':'No access':has?'Granted':'Removed'}</b></li>;
    })}</ul>
    <p>This revokes the member’s workspace API keys and related pending invitations. {!next&&'Their sessions in this workspace will end.'}</p>
    <div className="bill-tools"><button onClick={cancel}>Cancel</button>
      <button className="bill-primary" onClick={apply}>{next?'Confirm role change':'Confirm removal'}</button></div>
  </Modal>;
}
