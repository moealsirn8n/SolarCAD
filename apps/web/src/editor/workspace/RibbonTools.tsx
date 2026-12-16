import type {ReactNode} from 'react';
import {Glyph,type SymbolName} from './Glyph';
export const blue='#74caff',gold='#ffca65',green='#60e6bf';
export function Key({icon,text,run,active,disabled,color=blue,label,large=false}:{icon:SymbolName;text:string;run:()=>void;active?:boolean;disabled?:boolean;color?:string;label?:string;large?:boolean}){
  return <button className={large?'rb-big':'rb-small'} aria-pressed={active} disabled={disabled} aria-label={label??text} title={label?text+' · '+label:text} onClick={run}>
    <Glyph name={icon} color={color} size={large?36:17}/><span>{text}</span></button>
}
export function Group({name,children}:{name:string;children:ReactNode}){
  return <section className="rb-group"><div>{children}</div><small>{name}</small></section>
}
