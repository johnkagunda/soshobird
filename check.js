const p=require('@babel/parser'),fs=require('fs');
[
  'components/AnimatedTabBar.tsx',
  'components/SiteFooter.tsx',
  'components/MobileMenu.tsx',
  'components/DesktopLayout.tsx',
  'app/(protected)/(tabs)/_layout.tsx',
  'app/footer-info.tsx',
].forEach(f=>{
  try{p.parse(fs.readFileSync(f,'utf8'),{sourceType:'module',plugins:['typescript','jsx']});process.stdout.write('OK: '+f+'\n')}
  catch(e){process.stdout.write('ERR: '+f+' '+e.message.slice(0,80)+'\n')}
});
