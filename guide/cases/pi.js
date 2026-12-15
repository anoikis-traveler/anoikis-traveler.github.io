const input=document.querySelector('#hours'), result=document.querySelector('output');
function update(){
 const fr=document.documentElement.lang==='fr';
 if(!input.validity.valid){ result.textContent=fr?'Choisissez de 1 à 168 heures.':'Enter 1 to 168 hours.'; return; }
 const cycles=input.valueAsNumber*2, fmt=n=>n.toLocaleString(fr?'fr-FR':'en-US');
 result.textContent=cycles+' cycles · '+fmt(cycles*3000)+' Microorganisms → '+fmt(cycles*20)+' Bacteria';
}
input.addEventListener('input',update);update();