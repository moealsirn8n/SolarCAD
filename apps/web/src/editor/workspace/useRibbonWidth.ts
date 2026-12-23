import {useSyncExternalStore} from 'react';

export const ribbonTabsWidth=620;

function listen(refresh:()=>void){
  window.addEventListener('resize',refresh);
  return ()=>window.removeEventListener('resize',refresh);
}

export function useRibbonWidth(){
  return useSyncExternalStore(listen,()=>window.innerWidth);
}
