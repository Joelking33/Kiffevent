// Génère une courte vidéo (y4m) d'un QR code, pour simuler la caméra : node make-qr-video.js <texte> <sortie.y4m>  (nécessite ffmpeg)
const fs=require("fs"),{execSync}=require("child_process");
const OUT=process.argv[3]||"/tmp/qr.y4m";
const qr=require(require("path").join(__dirname,"..","client","js","vendor","qrcode-generator.js"));
const q=qr(0,"M"); q.addData(process.argv[2]); q.make();
const n=q.getModuleCount(), s=12, m=4, W=(n+2*m)*s;
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><rect width="100%" height="100%" fill="#fff"/>`;
for(let r=0;r<n;r++)for(let c=0;c<n;c++) if(q.isDark(r,c)) svg+=`<rect x="${(c+m)*s}" y="${(r+m)*s}" width="${s}" height="${s}"/>`;
fs.writeFileSync(""+OUT+".svg",svg+"</svg>");
execSync(`ffmpeg -y -loglevel error -loop 1 -i "${OUT}.svg" -vf "scale=640:480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p" -t 3 -r 10 "${OUT}"`);
