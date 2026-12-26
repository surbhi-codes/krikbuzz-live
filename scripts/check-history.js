// Check every reachable revision and the staged snapshot without logging secret values.
import { execFileSync } from 'node:child_process'
const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:32*1024*1024})
const seen=new Set(), flagged=new Set()
const privatePath=/(^|\/)(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|\.npmrc|\.wrangler\/.*|secrets\/.*|.*\.(?:pem|p12|pfx|key|jwk|sqlite\w*|db|har)|(?:credentials|secrets).*\.json)$/i
const token=/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|gsk_|AIza|AKIA|xox[baprs]-)[A-Za-z0-9_-]{16,}|(?:ADMIN_PASSWORD|VAPID_PRIVATE_KEY|AI_API_KEY|CLOUDFLARE_API_TOKEN)[ \t]*=[ \t]*["']?[^\s"']{8,}|"d"\s*:\s*"[a-zA-Z0-9_-]{43}"/
function check(list) {
  for(const entry of list.split('\0').filter(Boolean)){
    const [metadata,path]=entry.split('\t')
    if(privatePath.test(path)&&path!=='.env.example') flagged.add(path)
    const sha=metadata.split(' ')[1]==='blob'?metadata.split(' ')[2]:metadata.split(' ')[1]
    if(seen.has(sha))continue
    seen.add(sha)
    const content=git('cat-file','blob',sha)
    if(token.test(content))flagged.add(path)
  }
}
const revisions=git('rev-list','--all').trim().split(/\s+/).filter(Boolean)
for(const id of revisions)check(git('ls-tree','-r','-z',id))
check(git('ls-files','--stage','-z'))
console.log('Checked', revisions.length,'reachable commits and the index,',seen.size,'unique blobs.')
if(flagged.size){
  console.error('Review these paths before publication:',[...flagged])
  process.exitCode=1
}else console.log('No matching credential patterns or private paths. Review changes before pushing.')
