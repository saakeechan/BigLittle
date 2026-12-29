function blueprint(){
 const ctx=document.querySelector('canvas').getContext('2d')
 ctx.scale(3,3)
 ctx.translate(266,110)
 ctx.rotate(-.32)
 const ink='#413c36', paper='#fff7ea', orange='#ff793e'
 ctx.lineWidth=.95
 ctx.lineJoin='round'
 function path(points,fill,stroke=ink){
   ctx.beginPath()
   for(const [x,y] of points)ctx.lineTo(x,y)
   if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
   ctx.strokeStyle=stroke
   ctx.stroke()
 }
 function pt(x,r,a,y=0){return [x+.54*r*Math.cos(a),y+r*Math.sin(a)]}
 function ring(x,r,fill,y=0){
   ctx.beginPath()
   ctx.ellipse(x,y,.54*r,r,0,0,Math.PI*2)
   if(fill){ctx.fillStyle=fill;ctx.fill()}
   ctx.strokeStyle=ink
   ctx.stroke()
 }
 function cylinder(x,w,r,color=paper){
   ring(x+w,r,color)
   path([[x,-r],[x+w,-r],[x+w,r],[x,r]],color,color)
   for(const y of [-r,r])path([[x,y],[x+w,y]])
   for(let i=0;i<14;i++){
     const a=i*.088
     path([pt(x,r,a),pt(x+w,r,a)],null,'#49382b88')
   }
   ring(x,r,color)
 }
 function gear(x,w,r,n,color){
   const face=[]
   for(let i=0;i<n;i++){
     for(const [t,h] of [[0,0],[.18,10],[.54,10],[.72,0]]){
       face.push(pt(x,r+h,Math.PI*2*(i+t)/n))
     }
   }
   const back=face.map(([a,b])=>[a+w,b])
   path(back,color)
   const sides=face.map((p,i)=>{
     const j=(i+1)%face.length
     return [p,back[i],back[j],face[j]]
   }).sort((a,b)=>b[0][0]-a[0][0])
   for(const side of sides)path(side,side[0][1]>side[2][1]? '#edaa79':color)
   path(face,color)
   ring(x,r-4)
   ring(x,r-9,paper)
   for(let i=0;i<6;i++){
     const [a,b]=pt(x,r*.67,i*Math.PI/3)
     ring(a, r*.16,ink,b)
     ring(a+1,r*.13,'#ffc59b',b)
   }
   cylinder(x-9,9,r*.36,color)
   ring(x-9,r*.23,ink)
   ring(x-8,r*.19,paper)
 }
 ctx.setLineDash([8,4,2,4])
 path([[-310,0],[310,0]],null,'#877565')
 ctx.setLineDash([])
 for(const [x,r] of [[-24,98],[121,69],[-128,48]]){
   path([[x,-r-23],[x,r+24]],null,'#c7aa8f')
   path([[x-7,-r],[x+65,-r]],null,'#c7aa8f')
   path([[x-7,r],[x+65,r]],null,'#c7aa8f')
 }
 cylinder(166,74,14)
 cylinder(151,28,21,orange)
 gear(86,26,44,16,paper)
 cylinder(43,28,25)
 ring(43,17,orange)
 ring(43,12,ink)
 gear(-32,31,72,22,orange)
 cylinder(-113,23,42)
 ring(-113,35,orange)
 ring(-113,24,paper)
 ring(-113,18,ink)
 ring(-110,15,paper)
 for(let i=0;i<12;i++){
   const [x,y]=pt(-113,29,i*Math.PI/6)
   ring(x,4,paper,y)
 }
 cylinder(-166,22,23,orange)
 ring(-166,15,ink)
 cylinder(-252,67,13)
 cylinder(-222,10,18)
 path([[-241,-12],[-202,-12],[-197,-9],[-238,-9]],paper)
}
blueprint()
