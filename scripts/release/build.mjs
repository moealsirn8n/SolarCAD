import {execFileSync} from 'node:child_process';

const images=process.env.SOLARCAD_IMAGES||'sc14-candidate';
const build=process.env.SOLARCAD_BUILD_ID||execFileSync('git',['rev-parse','--verify','HEAD'],{encoding:'utf8'}).trim();
if(!/^[a-z][a-z0-9-]{1,50}$/.test(images)||!/^[-a-zA-Z0-9_.]{1,80}$/.test(build)){
  throw Error('Use a local Compose project name and a short release identifier');
}
execFileSync('docker',['compose','-p',images,'-f','compose.yaml','build',
  '--build-arg','SOLARCAD_BUILD_ID='+build,'api','worker','exporter','web'],{stdio:'inherit'});
console.log('Built',images,'for',build);
