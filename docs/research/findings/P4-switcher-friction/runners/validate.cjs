// Parses the fixture with Postman's own SDK (postman-collection) and lists what it sees.
const path=require('path'),fs=require('fs');
const [, , vendorDir, fixtures]=process.argv;
const {Collection}=require(path.join(vendorDir,'postman-collection'));
const c=new Collection(JSON.parse(fs.readFileSync(path.join(fixtures,'orders.postman_collection.json'),'utf8')));
let n=0;c.forEachItem(i=>{n++;console.log(i.request.method.padEnd(6),i.name,'| auth:',i.getAuth()?i.getAuth().type:'none','| examples:',i.responses.count())});
console.log('requests',n,'collection vars',c.variables.count());
