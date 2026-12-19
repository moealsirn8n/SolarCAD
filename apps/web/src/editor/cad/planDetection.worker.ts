import {detectPlan,type Scan} from './planDetection';

self.onmessage=({data}:MessageEvent<Scan>)=>self.postMessage(detectPlan(data));
