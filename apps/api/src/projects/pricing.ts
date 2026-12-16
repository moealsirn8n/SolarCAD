export type Material={item:string;quantity:number;unit:string;source:string};
export type Extra={item:string;quantity:number;price:number};
export type Offer={name:string;prices:number[];extras:Extra[];markup:number;tax:number;notes:string;
  study?:string;retail:number;credit:number;maintenance:number};
export type Energy={name:string;source:string;onsite:number;exported:number};
export type Estimate={id:string;revision:number;version:number;created:string;deleted:boolean;data:Priced};
export type Priced=ReturnType<typeof price>;

// AED line amounts round to fils before summation. Energy rates allow sub-fils.
export function price(bom:Material[],offer:Offer,energy?:Energy){
  if(bom.length!==offer.prices.length)throw Error('Check the price for each material.');
  function minor(amount:number){
    const cents=Math.round((amount+Math.sign(amount)*Number.EPSILON*Math.abs(amount))*100);
    if(!Number.isSafeInteger(cents)||Math.abs(cents)>1e14)throw Error('Amount outside the estimate range.');
    return cents;
  }
  const lines=[...bom.map((b,i)=>({...b,price:offer.prices[i]})),
    ...offer.extras.map(x=>({...x,unit:'ea',source:'Additional item'}))]
    .map(l=>({...l,amount:minor(l.quantity*l.price)/100}));
  const cost=minor(lines.reduce((s,l)=>s+l.amount,0));
  const markup=Math.round(cost*offer.markup/100);
  const tax=Math.round((cost+markup)*offer.tax/100);
  const total=(cost+markup+tax)/100;
  minor(total);
  const annual=energy?minor(energy.onsite*offer.retail+energy.exported*offer.credit-offer.maintenance)/100:undefined;
  return {offer,energy,lines,cost:cost/100,markup:markup/100,tax:tax/100,total,annual,
    payback:annual!==undefined&&annual>0&&total>0?total/annual:undefined};
}
