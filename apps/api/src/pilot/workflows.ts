export const workflows=[
  ['Account access','Verify your address, sign in and try password recovery.','/account'],
  ['Project setup','Create a fictional site and choose the project equipment.','/start'],
  ['CAD and wiring','Place panels, route a string, move a cable and check undo.','/drawings'],
  ['3D and simulation','Adjust the structure height, run a study and check the result.','/drawings'],
  ['Review and approval','Submit a version and check the review history.','/reviews'],
  ['Reports and exports','Download a report and compare it with the saved design.','/reports']
] as const;
export const severities=['Critical','High','Medium','Low'] as const;
export type Workflow=typeof workflows[number][0];
export type Severity=typeof severities[number];
export type Result={
  title:string;workflow:Workflow;steps:string;expected:string;actual:string;
  severity?:Severity;reporter:string;owner?:string;
  state:'Reported'|'In progress'|'Retest'|'Verified'|'Passed'|'Withdrawn';
  fix?:string;retest?:string;reason?:string;
};
export type Event<T=Result>={
  id:string;version:number;seq:string;actor:string;author:string|null;created:string;
  build:string;action:string;data:T;ownerName:string|null;reporterName:string|null;
};
export type Decision={decision:'Hold'|'Recommend wider testing';reason:string};
export type Board={
  items:Event[];build:string;missing:Workflow[];blockers:number;checkpoint:string;
  decision?:Event<Decision>;
};
export const closed=(r:Result)=>['Verified','Passed','Withdrawn'].includes(r.state);
