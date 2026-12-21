// Dimensions are fractions of the enclosure. The origin is the lower centre.
export type Part=(x:number,z:number,width:number,height:number,raise:number,colour:string)=>void;
export function caseFront(role:string,part:Part,ways=4){
  const dark='#263946',bright='#eaf1f5',steel='#899caa',ink='#475e70';
  const meter=role==='Meter DB',main=role==='Main DB',inv=role==='Inverter';
  const band=inv?'#11ab9b':meter?'#2074a5':main?'#d48b2d':role==='Solar DB'?'#157c69':'#565ba2';
  const slots=(x:number,y:number,w:number,count:number)=>{
    for(let j=0;j<count;j++)part(x,y+j*.029,w,.012,.015,ink);
  };
  part(0,.5,.96,.97,.008,bright);
  if(inv){
    for(const side of [-1,1]){
      part(side*.449,.5,.067,.91,.016,steel);
      for(let i=0;i<11;i++)part(side*.449,.22+.055*i,.055,.022,.022,dark);
    }
    part(0,.665,.82,.225,.017,dark);
    part(0,.545,.82,.02,.022,band);
    part(-.07,.67,.29,.099,.023,'#65d4cc');
    for(let j=0;j<3;j++)part(.13+.056*j,.67,.026,.03,.022,j?'#8baabc':'#3df7a6');
    slots(0,.14,.51,5);
    part(0,.04,.73,.08,.015,ink);
    for(let j=0;j<8;j++)part((j-3.5)*.079,-.008,.041,.077,.021,j%2?'#34414b':'#b1513c');
    return;
  }
  part(0,.966,1,.045,.029,steel);
  part(0,.882,.85,.066,.016,band);
  part(.368,.485,.066,.167,.024,dark);
  part(.367,.467,.023,.088,.034,steel);
  for(const z of [.22,.74])part(-.476,z,.038,.084,.018,ink);
  if(meter){
    part(-.04,.61,.575,.337,.019,dark);
    part(-.04,.61,.455,.282,.022,'#7095a5');
    part(-.04,.635,.33,.12,.026,'#d5eded');
    part(-.05,.65,.235,.024,.03,dark);
    for(let j=0;j<3;j++)part(-.14+.10*j,.54,.041,.026,.029,j?'#274758':'#49f490');
    part(-.04,.34,.455,.081,.016,steel);
  }else if(main){
    part(0,.494,.014,.73,.014,steel);
    part(-.199,.61,.277,.30,.016,dark);
    part(-.199,.65,.145,.138,.026,'#151f2c');
    part(-.199,.68,.12,.057,.041,'#dc5743');
    for(const z of [.12,.73])slots(.21,z,.245,3);
    slots(-.20,.12,.245,3);
  }else{
    part(-.038,.606,.626,.162,.016,dark);
    const n=Math.max(2,Math.min(7,ways)),pitch=.538/n;
    for(let i=0;i<n;i++){
      const x=-.038+pitch*(i-(n-1)/2);
      part(x,.606,pitch*.88,.125,.02,'#b6cbd8');
      part(x,.622,pitch*.68,.04,.027,ink);
    }
    part(-.045,.393,.19,.11,.022,'#f3b72e');
    part(-.045,.393,.094,.055,.032,'#c74636');
    slots(0,.108,.58,4);
  }
}
