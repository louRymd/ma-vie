/* Horoscope du jour : calculé sur la vraie position des astres, comparée au signe de la personne.
   Positions : formules de Paul Schlyter (calcul dans l'appli, aucun site appelé). Lecture : maisons solaires et aspects de la tradition astrologique. */
const SIGNES=[['capricorne','Capricorne','♑'],['verseau','Verseau','♒'],['poissons','Poissons','♓'],['belier','Bélier','♈'],['taureau','Taureau','♉'],['gemeaux','Gémeaux','♊'],['cancer','Cancer','♋'],['lion','Lion','♌'],['vierge','Vierge','♍'],['balance','Balance','♎'],['scorpion','Scorpion','♏'],['sagittaire','Sagittaire','♐']];
const FINS=[19,18,20,19,20,21,22,22,22,22,21,21]; // dernier jour du signe qui commence le mois précédent
const signeDe=(m,j)=>SIGNES[j<=FINS[m-1]?m-1:m%12];
const ZOD=['belier','taureau','gemeaux','cancer','lion','vierge','balance','scorpion','sagittaire','capricorne','verseau','poissons'];
const nomSigne=i=>SIGNES.find(s=>s[0]===ZOD[i])[1];
/* N, i, w, a, e, M : valeur de départ puis variation par jour */
const ORB={Mercure:[48.3313,3.24587e-5,7.0047,5e-8,29.1241,1.01444e-5,.387098,.205635,5.59e-10,168.6562,4.0923344368],Vénus:[76.6799,2.4659e-5,3.3946,2.75e-8,54.891,1.38374e-5,.72333,.006773,-1.302e-9,48.0052,1.6021302244],Mars:[49.5574,2.11081e-5,1.8497,-1.78e-8,286.5016,2.92961e-5,1.523688,.093405,2.516e-9,18.6021,.5240207766],Jupiter:[100.4542,2.76854e-5,1.303,-1.557e-7,273.8777,1.64505e-5,5.20256,.048498,4.469e-9,19.895,.0830853001],Saturne:[113.6634,2.3898e-5,2.4886,-1.081e-7,339.3939,2.97661e-5,9.55475,.055546,-9.499e-9,316.967,.0334442282]};
function ciel(j){ // longitudes en degrés à midi (temps universel) du jour AAAA-MM-JJ
  const R=Math.PI/180,S=x=>Math.sin(x*R),C=x=>Math.cos(x*R),T=(y,x)=>Math.atan2(y,x)/R,m=x=>(x%360+360)%360;
  const d=Date.parse(j+'T12:00:00Z')/864e5+2440587.5-2451543.5;
  const orbite=(M,e,a)=>{let E=M+e/R*S(M)*(1+e*C(M));for(let k=0;k<6;k++)E-=(E-e/R*S(E)-M)/(1-e*C(E));const x=a*(C(E)-e),y=a*Math.sqrt(1-e*e)*S(E);return [T(y,x),Math.hypot(x,y)]};
  const plan=(N,i,u,r)=>[r*(C(N)*C(u)-S(N)*S(u)*C(i)),r*(S(N)*C(u)+C(N)*S(u)*C(i))];
  const ws=282.9404+4.70935e-5*d,Ms=m(356.047+.9856002585*d),[vs,rs]=orbite(Ms,.016709-1.151e-9*d,1),Ls=m(ws+Ms),ls=m(vs+ws),o={Soleil:ls};
  const N=125.1228-.0529538083*d,w=318.0634+.1643573223*d,Mm=m(115.3654+13.0649929509*d),[v,r]=orbite(Mm,.0549,60.2666),[x,y]=plan(N,5.1454,v+w,r),Lm=N+w+Mm,D=Lm-Ls,F=Lm-N;
  o.Lune=m(T(y,x)-1.274*S(Mm-2*D)+.658*S(2*D)-.186*S(Ms)-.059*S(2*Mm-2*D)-.057*S(Mm-2*D+Ms)+.053*S(Mm+2*D)+.046*S(2*D-Ms)+.041*S(Mm-Ms)-.035*S(D)-.031*S(Mm+Ms)-.015*S(2*F-2*D)+.011*S(Mm-4*D));
  for(const [n,q] of Object.entries(ORB)){const [a,b]=orbite(m(q[9]+q[10]*d),q[7]+q[8]*d,q[6]),[X,Y]=plan(q[0]+q[1]*d,q[2]+q[3]*d,a+q[4]+q[5]*d,b);o[n]=m(T(Y+rs*S(ls),X+rs*C(ls)))}
  return o;
}
/* La Lune, selon la maison qu'elle traverse pour ton signe : le climat du jour */
const LUNE=[["La Lune est dans ton signe : tu ressens tout plus fort, et on te remarque. Fais passer tes envies en premier.","Lune chez toi : ton humeur donne le ton. Commence la journée par quelque chose qui te ressemble.","La Lune passe dans ton signe, une fois par mois seulement. Bon moment pour lancer ce qui compte pour toi."],
["La Lune éclaire l'argent et la sécurité. Regarde où part ton énergie, et ton budget aussi.","Besoin de concret : avance sur ce qui te rassure vraiment.","Journée pour connaître ta valeur. Ne brade ni ton temps, ni ton travail."],
["Ça parle, ça écrit, ça bouge. Passe l'appel que tu remets à plus tard.","La Lune délie les langues : dis les choses simplement, elles passeront bien.","Un message ou une rencontre proche peut changer ton programme. Garde un peu de place."],
["La Lune te ramène chez toi. Le calme et les proches passent avant le reste.","Besoin de cocon : soigne ton nid, même si tu es loin.","Un sujet de maison ou de famille demande ton attention. Fais-le en douceur."],
["La Lune met du plaisir au programme : séduis, crée, amuse-toi.","Cœur léger : laisse-toi surprendre, tu n'as rien à prouver.","Ta créativité est au plus haut. Montre ce que tu fais."],
["La Lune aime l'ordre : une liste courte, et tout s'allège.","Journée pratique : range, trie, termine. Et ménage ton corps.","Les petits réglages d'aujourd'hui te feront gagner du temps toute la semaine."],
["La Lune est en face de ton signe : l'autre est au centre. Écoute avant de répondre.","Journée à deux, en amour comme en affaires. Cherche l'accord, pas la victoire.","Quelqu'un te tend un miroir. Ce qu'il te montre est utile."],
["La Lune va au fond des choses. Dis ce que tu gardais pour toi, à la bonne personne.","Émotions profondes : laisse partir ce qui te pèse.","Bon jour pour régler une question d'argent partagé ou une vieille histoire."],
["La Lune t'ouvre l'horizon : voyage, projet lointain, nouvelle idée.","Envie d'ailleurs : prends de la hauteur, la réponse est plus loin que ton quartier.","Apprends quelque chose aujourd'hui, ça te servira plus vite que prévu."],
["La Lune éclaire ta carrière. On te voit : montre ton meilleur travail.","Journée d'ambition : pose un acte clair vers ton objectif.","Une personne qui compte regarde ce que tu fais. Reste fidèle à ta ligne."],
["La Lune réveille tes amis et ton réseau. Une bonne idée viendra d'une conversation.","Pense collectif : demande un coup de main, on te dira oui.","Un projet d'avenir prend forme. Parles-en autour de toi."],
["La Lune passe juste avant ton signe : ralentis, recharge, garde tes plans pour toi.","Journée en coulisses. Le repos est aussi une façon d'avancer.","Ton intuition parle bas mais juste. Offre-toi un moment de silence."]];
/* Vénus (amour) et Mars (énergie), selon la maison traversée */
const VENUS=["Vénus est dans ton signe : ton charme opère sans effort.","l'affection passe par le concret et les petits gestes.","un mot bien choisi vaut une déclaration.","la tendresse se vit à la maison, sans mise en scène.","période de séduction : ose le premier pas.","l'amour se montre dans les attentions du quotidien.","Vénus favorise le couple et les vraies rencontres.","les liens s'approfondissent, la sincérité attire.","une rencontre venue d'ailleurs peut te plaire.","ton sérieux séduit, peut-être dans le cadre du travail.","l'amitié peut devenir autre chose.","garde ton jardin secret, rien ne presse."];
const MARS=["Mars est dans ton signe : beaucoup d'élan, attention à l'impatience.","tu te bats pour gagner plus, et tu as raison.","tu as la réplique rapide : vise juste plutôt que fort.","l'énergie part dans la maison et la famille.","tu oses, et ça se voit.","grosse capacité de travail : avance, sans t'épuiser.","on te pousse à réagir : choisis tes combats.","tu vas au bout des choses, même des plus compliquées.","un projet loin de chez toi te donne des ailes.","ton ambition est en marche, fonce sur le travail.","à plusieurs, tu vas plus vite.","garde des forces, le vrai départ arrive bientôt."];
/* Aspect le plus serré de la Lune : [ensemble, harmonie, tension] */
const ASP={Soleil:["nouvelle Lune : pose une intention, un cycle commence.","tête et cœur sont d'accord.","tiraillement entre envie et devoir : coupe la poire en deux."],Mercure:["tu trouves les bons mots.","les échanges sont fluides, profite-en pour négocier.","relis avant d'envoyer, un malentendu est vite arrivé."],Vénus:["douceur et jolies attentions.","bon moment pour faire plaisir, ou te faire plaisir.","un petit manque de tendresse : demande-la."],Mars:["énergie forte : bouge ton corps.","tu avances vite et bien.","les nerfs sont à vif : respire avant de répondre."],Jupiter:["la chance est de ton côté, vois grand.","de l'optimisme et une porte qui s'ouvre.","attention aux excès et aux promesses trop belles."],Saturne:["sérieux et recul : une chose à la fois.","ta patience paie, du solide se construit.","un peu de poids sur les épaules : ne te juge pas trop."]};
function horoscope(s,j){
  const c=ciel(j),k=ZOD.indexOf(s),sg=p=>Math.floor(c[p]/30),h=p=>(sg(p)-k+12)%12,n=Math.floor(Date.parse(j)/864e5);
  let best=null;
  for(const p of Object.keys(ASP)){const e=Math.abs((c.Lune-c[p]+540)%360-180);for(const [a,t] of [[0,0],[60,1],[90,2],[120,1],[180,2]]){const o=Math.abs(e-a);if(o<=7&&(!best||o<best.o))best={o,p,a,t}}}
  const ph=(c.Lune-c.Soleil+360)%360,maj=x=>x[0].toUpperCase()+x.slice(1);
  let jour;
  if(best){const pl=best.p==='Soleil'&&best.a===180;jour=pl?'Pleine Lune : les émotions montent, ne décide rien à chaud.':`Lune et ${best.p} : ${ASP[best.p][best.t]}`;if(best.p==='Soleil'&&best.a===0)jour=maj(ASP.Soleil[0])}
  else jour=ph<180?'Lune croissante : commence, ajoute, construis.':'Lune décroissante : termine, trie, allège.';
  return {phrase:LUNE[h('Lune')][n%3],jour,amour:maj(VENUS[h('Vénus')]),energie:maj(MARS[h('Mars')]),ciel:`Lune en ${nomSigne(sg('Lune'))}, Soleil en ${nomSigne(sg('Soleil'))}, Vénus en ${nomSigne(sg('Vénus'))}, Mars en ${nomSigne(sg('Mars'))}`};
}
if(typeof module!=='undefined')module.exports={SIGNES,signeDe,ciel,horoscope};
