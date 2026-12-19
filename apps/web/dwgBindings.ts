import type {Plugin} from 'vite';

// LibreDWG 0.9.14 ships Emscripten glue that compiles JS strings at runtime.
// Use equivalent synchronous closures in the CAD worker so our CSP stays intact.
// Reject incompatible glue at build time if the dependency changes.
export function dwgBindings():Plugin{
  return {name:'solarcad-dwg-bindings',enforce:'pre',
    transform(code,id){
      if(!id.replaceAll('\\','/').endsWith('/@mlightcad/libredwg-web/wasm/libredwg-web.js'))return;
      const from=code.indexOf('function createJsInvoker(');
      const to=code.indexOf('function craftInvokerFunction(',from);
      const start=code.indexOf('var captures={toValue:Emval.toValue}',to);
      const end=code.indexOf('var functionName=',start);
      if(from<0||to<from||start<to||end<start)throw Error('Check LibreDWG WebAssembly binding compatibility.');
      const patched=code.slice(0,from)+`
        function createJsInvoker(types,method,returns,asyncCall){
          if(asyncCall)throw Error('Unexpected asynchronous CAD binding');
          const stack=usesDestructorStack(types);
          return function(name,fail,invoke,target,dispose,read,receiver,...converters){
            return function(...args){
              const dtors=stack?[]:null,values=[];
              if(method)values.push(receiver(dtors,this));
              for(let i=0;i<types.length-2;i++)values.push(converters[i](dtors,args[i]));
              const result=invoke(target,...values);
              if(stack)dispose(dtors);
              else{
                let next=types.length-2;
                const first=method?1:2;
                for(let i=first;i<types.length;i++){
                  if(types[i].destructorFunction!==null)converters[next++](values[i-first]);
                }
              }
              if(returns)return read(result);
            };
          };
        }
      `+code.slice(to,start)+`
        const invokerFunction=function(handle,methodName,destructorsRef,args){
          const values=argFromPtr.map((read,i)=>read(args+i*GenericWireTypeSize));
          const object=kind===3?undefined:Emval.toValue(handle);
          let result;
          switch(kind){
            case 0:result=object(...values);break;
            case 1:result=object[getStringOrSymbol(methodName)](...values);break;
            case 2:result=Reflect.construct(object,values);break;
            case 3:result=values.at(-1);break;
            default:throw Error('Unsupported CAD binding');
          }
          if(!retType.isVoid)return emval_returnValue(toReturnWire,destructorsRef,result);
        };
      `+code.slice(end);
      if(patched.includes('new Function('))throw Error('Unexpected dynamic CAD binding.');
      return {code:patched,map:null};
    }
  };
}
