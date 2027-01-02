/* Horoscope du jour : calculé sur la vraie position des astres, comparée au signe de la personne.
   Positions : formules de Paul Schlyter (calcul dans l'appli, aucun site appelé). Lecture : maisons solaires et accords entre signes de la tradition astrologique. */
const SIGNES=[['capricorne','Capricorne','♑'],['verseau','Verseau','♒'],['poissons','Poissons','♓'],['belier','Bélier','♈'],['taureau','Taureau','♉'],['gemeaux','Gémeaux','♊'],['cancer','Cancer','♋'],['lion','Lion','♌'],['vierge','Vierge','♍'],['balance','Balance','♎'],['scorpion','Scorpion','♏'],['sagittaire','Sagittaire','♐']];
const FINS=[19,18,20,19,20,21,22,22,22,22,21,21]; // dernier jour du signe qui commence le mois précédent
const signeDe=(m,j)=>SIGNES[j<=FINS[m-1]?m-1:m%12];
const ZOD=['belier','taureau','gemeaux','cancer','lion','vierge','balance','scorpion','sagittaire','capricorne','verseau','poissons'];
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
/* Perso : la maison que la Lune traverse pour ton signe */
const PERSO=[["Ta journée : pense à toi d'abord.","On te remarque, profites-en.","Lance ce qui compte pour toi."],["Besoin de sécurité, avance sur du concret.","Regarde où part ton argent.","Ne brade pas ton temps."],["Passe l'appel que tu repousses.","Dis les choses simplement.","Garde de la place pour l'imprévu."],["Envie de cocon, écoute-la.","Appelle tes proches.","Du calme avant tout."],["Amuse-toi, tu n'as rien à prouver.","Crée quelque chose, même petit.","Dis oui à ce qui te fait rire."],["Range un peu, ça t'allège.","Une liste courte, et c'est tout.","Ménage ton corps."],["Écoute avant de répondre.","Journée à deux, cherche l'accord.","Quelqu'un a quelque chose à t'apprendre."],["Laisse partir ce qui te pèse.","Confie-toi à la bonne personne.","Va au fond des choses."],["Envie d'ailleurs, vois plus loin.","Apprends un truc nouveau.","Prends de la hauteur."],["Pense à tes grands objectifs.","Tiens ta ligne, on te regarde.","Fais un pas clair vers ton but."],["Vois tes amis, ça fait du bien.","Demande un coup de main.","Partage ton idée."],["Ralentis, recharge.","Garde tes plans pour toi.","Écoute ton intuition."]];
/* Travail (Mercure), amour (Vénus) : du jour à ménager au très bon jour */
const TON={travail:[["Relis avant d'envoyer.","Pas de grande décision aujourd'hui.","Un malentendu est vite arrivé.","Une seule chose à la fois."],["Avance tranquillement.","Termine ce qui est commencé.","Prépare la suite.","Journée de fond, sans pression."],["Bon jour pour relancer.","Les échanges passent bien.","Propose, on t'écoute.","Tu avances bien."],["Négocie, c'est le moment.","Ose la grosse demande.","Tu trouves les bons mots.","Fonce sur le plus important."]],
amour:[["Pas de conclusions trop vite.","Demande la tendresse qui te manque.","Laisse passer l'orage.","Garde ton jardin secret."],["Rien ne presse.","Les petits gestes comptent.","Calme plat, et c'est très bien.","Reste simple."],["Un message peut faire plaisir.","Douceur au programme.","On te trouve du charme.","Dis ce que tu ressens."],["Ton charme opère tout seul.","Ose le premier pas.","Belle rencontre possible.","Le cœur est grand ouvert."]]};
const PHASES=[['🌑','Nouvelle Lune'],['🌒','Lune croissante'],['🌓','Premier quartier'],['🌔','Lune presque pleine'],['🌕','Pleine Lune'],['🌖','Lune décroissante'],['🌗','Dernier quartier'],['🌘','Fin de Lune']];
const phase=a=>{const q=Math.round(a/90);return PHASES[Math.abs(a-q*90)<=6.5?q%4*2:Math.floor(a/90)*2+1]};
/* Accord entre deux signes : même signe et trigone très bons, sextile bon, carré et opposition tendus */
const ACC=[2,0,1,-1,2,0,-1],accord=(a,b)=>{const d=Math.abs(a-b);return ACC[Math.min(d,12-d)]};
/* Le détail, affiché au clic */
const SENS=["On repart de zéro : bon moment pour poser une intention.","Ça démarre doucement : fais un premier petit pas.","Il faut choisir : tranche ce qui traîne.","Tout s'accélère : peaufine avant de montrer.","Tout est plus fort, les émotions aussi : laisse retomber avant de décider.","On récolte et on partage : dis merci, transmets.","On trie : garde l'utile, lâche le reste.","Le cycle se termine : repose-toi et boucle ce qui peut l'être."];
const THEME=["toi, ton image et tes envies","ton argent et ta sécurité","les messages, les échanges et les petits trajets","la maison et la famille","le plaisir et la création","l'organisation et ta forme","les autres, le couple et les accords","l'intime et ce qu'il faut laisser partir","les voyages et ce que tu apprends","ta carrière et tes objectifs","les amis et les projets à plusieurs","le repos et l'intuition"];
const CONSEIL={travail:["Garde les sujets sensibles pour un autre jour et fais relire ce qui compte.","Rien à forcer : avance sur le fond et prépare la suite.","Profite-en pour relancer, proposer et caler des rendez-vous.","C'est le bon jour pour négocier, demander ou présenter une idée."],amour:["Si ça se tend, laisse passer la journée avant d'en parler.","Pas besoin de grand geste, la simplicité suffit.","Prends des nouvelles de quelqu'un, ça peut compter.","Montre ce que tu ressens, c'est bien reçu."]};
const LIEN=n=>n>1?'elle est en plein accord avec ton signe':n===1?'elle soutient ton signe':n===0?'elle reste neutre pour ton signe':'elle bouscule un peu ton signe';
function horoscope(s,j){
  const c=ciel(j),k=ZOD.indexOf(s),sg=p=>Math.floor(c[p]/30),L=sg('Lune'),n=Math.floor(Date.parse(j)/864e5),nom=i=>SIGNES.find(x=>x[0]===ZOD[i])[1],th=i=>THEME[(i-k+12)%12];
  const dom=(t,cle,p,quoi,i)=>{const q=sg(p),a=accord(L,k)+accord(q,k)+accord(L,q),v=a<0?0:a<2?1:a<4?2:3;return [t,TON[cle][v][(n+i)%4],[CONSEIL[cle][v],`${p}, la planète ${quoi}, est en ${nom(q)} : ${LIEN(accord(q,k))} et met l'accent sur ${th(q)}.`]]};
  const ph=phase((c.Lune-c.Soleil+360)%360);
  return {i:PHASES.indexOf(ph),lune:ph[0],nom:ph[1],sens:SENS[PHASES.indexOf(ph)],lignes:[['Perso',PERSO[(L-k+12)%12][n%3],[`La Lune est en ${nom(L)} : aujourd'hui, l'accent est sur ${th(L)}.`]],dom('Travail','travail','Mercure','des échanges',0),dom('Amour','amour','Vénus',"de l'amour",2)]};
}
if(typeof module!=='undefined')module.exports={SIGNES,signeDe,ciel,horoscope};
