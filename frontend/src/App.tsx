import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Bot, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, CircleHelp, Clock3, Code2, Download, ExternalLink, FileText, History, Home, Layers3, Loader2, Menu, MessageSquare, Moon, MoreHorizontal, Plus, Search, Send, Settings, ShieldCheck, SlidersHorizontal, Sparkles, Sun, Trash2, Trophy, X, Zap } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { downloadExport, request } from './api'

type Model = { id: string; name: string; description?: string; context_length?: number; is_free: boolean }
type Result = { evaluation_id: number; model_id: string; model_name: string; status: 'success'|'error'; response?: string; error?: string; latency_ms?: number; usage?: {prompt_tokens?:number;completion_tokens?:number}; metrics?: Record<string, any> }
type Conversation = { id: string; title: string; updated_at: string; message_count: number }
type Evaluation = { id:number; run_id:string; prompt:string; model_id:string; model_name:string; response:string; status:string; latency_ms:number|null; metrics:Record<string,any>; rating:number|null; feedback:string|null; created_at:string }
type ChatTurn = { prompt:string; results:Result[] }

const nav = [
  {id:'home',label:'Home',icon:Home},
  {id:'playground',label:'Playground',icon:MessageSquare},
  {id:'models',label:'Model explorer',icon:Layers3},
  {id:'analytics',label:'Analytics',icon:BarChart3},
  {id:'leaderboard',label:'Leaderboard',icon:Trophy},
  {id:'history',label:'History',icon:History},
  {id:'settings',label:'Settings',icon:Settings}
]

export default function App(){
  const [page,setPage]=useState('home'),[theme,setTheme]=useState<'system'|'light'|'dark'>('system'),[dark,setDark]=useState(false)
  const [sidebarOpen,setSidebarOpen]=useState(false),[collapsed,setCollapsed]=useState(false),[models,setModels]=useState<Model[]>([]),[modelsLoading,setModelsLoading]=useState(true),[apiConfigured,setApiConfigured]=useState(false)
  const [selected,setSelected]=useState<string[]>([]),[prompt,setPrompt]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('')
  const [conversationId,setConversationId]=useState<string|null>(null),[turns,setTurns]=useState<ChatTurn[]>([]),[conversations,setConversations]=useState<Conversation[]>([]),[analytics,setAnalytics]=useState<any>(null),[search,setSearch]=useState(''),[fontScale,setFontScale]=useState(100)
  const [temperature,setTemperature]=useState(0.2),[maxTokens,setMaxTokens]=useState(1024),[rating,setRating]=useState<Record<number,number>>({})
  const [mobileModelPicker,setMobileModelPicker]=useState(false)

  useEffect(()=>{const apply=()=>{const isDark=theme==='dark'||(theme==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);setDark(isDark);document.documentElement.classList.toggle('dark',isDark)};apply();if(theme==='system'){const media=window.matchMedia('(prefers-color-scheme: dark)');media.addEventListener('change',apply);return()=>media.removeEventListener('change',apply)}},[theme])
  useEffect(()=>{document.documentElement.style.fontSize=`${15*fontScale/100}px`},[fontScale])
  const loadModels=async()=>{setModelsLoading(true);try{const data=await request<{models:Model[]}>('/api/models');setModels(data.models);setSelected(old=>old.length?old.filter(id=>data.models.some(m=>m.id===id)).slice(0,12):data.models.slice(0,2).map(m=>m.id));setError('')}catch(e){setError((e as Error).message)}finally{setModelsLoading(false)}}
  const loadConversations=async()=>{try{setConversations(await request<Conversation[]>('/api/conversations'))}catch{}}
  const loadAnalytics=async()=>{try{setAnalytics(await request('/api/analytics'))}catch{}}
  useEffect(()=>{request<any>('/api/health').then(x=>setApiConfigured(x.api_key_configured)).catch(()=>setError('Backend is not reachable. Start FastAPI on port 8000.'));loadModels();loadConversations();loadAnalytics()},[])
  const modelMap=useMemo(()=>new Map(models.map(m=>[m.id,m])),[models])
  const go=(id:string)=>{setPage(id);setSidebarOpen(false);if(id==='analytics'||id==='leaderboard')loadAnalytics();if(id==='history')loadConversations()}
  const newChat=()=>{setConversationId(null);setTurns([]);setPrompt('');setError('');setNotice('');setPage('playground');setSidebarOpen(false)}
  const toggleModel=(id:string)=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):old.length>=12?old:[...old,id])
  const send=async()=>{
    const clean=prompt.trim();if(!clean||busy)return
    if(!selected.length){setError('Select at least one free model before sending.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const validation=await request<{valid:boolean;message:string}>('/api/validate-prompt',{method:'POST',body:JSON.stringify({prompt:clean})})
      if(!validation.valid){setNotice(validation.message);setBusy(false);return}
      const result=await request<{conversation_id:string;results:Result[]}>('/api/chat',{method:'POST',body:JSON.stringify({conversation_id:conversationId,prompt:clean,model_ids:selected,temperature,max_tokens:maxTokens})})
      setConversationId(result.conversation_id);setTurns(old=>[...old,{prompt:clean,results:result.results}]);setPrompt('');setNotice(result.results.every(r=>r.status==='error')?'All selected models failed. Check the errors below.':`${result.results.filter(r=>r.status==='success').length} of ${result.results.length} models responded.`)
      loadConversations();loadAnalytics()
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const openConversation=async(id:string)=>{try{const data=await request<any>(`/api/conversations/${id}`);setConversationId(id);const grouped=new Map<string,ChatTurn>();for(const ev of data.evaluations as Evaluation[]){let turn=grouped.get(ev.run_id);if(!turn){turn={prompt:ev.prompt,results:[]};grouped.set(ev.run_id,turn)}turn.results.push({evaluation_id:ev.id,model_id:ev.model_id,model_name:ev.model_name,status:ev.status as any,response:ev.response,error:ev.status==='error'?ev.response:undefined,latency_ms:ev.latency_ms||0,metrics:ev.metrics})}setTurns([...grouped.values()]);setPage('playground');setError('');setNotice('Conversation loaded. Continue with another prompt below.')}catch(e){setError((e as Error).message)}}
  const removeConversation=async(id:string)=>{if(!confirm('Delete this conversation and its evaluation history?'))return;try{await request(`/api/conversations/${id}`,{method:'DELETE'});loadConversations();if(conversationId===id)newChat()}catch(e){setError((e as Error).message)}}
  const saveRating=async(id:number,value:number)=>{setRating(old=>({...old,[id]:value}));try{await request(`/api/evaluations/${id}/rating`,{method:'PATCH',body:JSON.stringify({rating:value})});setNotice('Your rating has been saved.');loadAnalytics()}catch(e){setError((e as Error).message)}}
  const importBackup=async(file:File|null)=>{if(!file)return;setError('');try{const parsed=JSON.parse(await file.text());const result=await request<any>('/api/import',{method:'POST',body:JSON.stringify(parsed)});setNotice(`Backup restored: ${result.imported_conversations} conversations and ${result.imported_evaluations} evaluations imported.`);loadConversations();loadAnalytics()}catch(e){setError((e as Error).message||'Invalid JSON backup. Please select a valid file.')}}
  const filteredModels=models.filter(m=>`${m.name} ${m.id}`.toLowerCase().includes(search.toLowerCase()))
  const selectedModels=models.filter(m=>selected.includes(m.id))
  const averageLatency=analytics?.leaderboard?.length?Math.round(analytics.leaderboard.reduce((n:number,m:any)=>n+(m.avg_latency_ms||0),0)/analytics.leaderboard.length):0
  const leaderboardRows=useMemo(()=>{
    const rows=(analytics?.leaderboard||[]).map((m:any)=>{
      const metrics=[m.avg_quality_proxy,m.avg_relevance_proxy,m.avg_completeness_proxy,m.avg_formatting_proxy]
      const hasAllMetrics=metrics.every((value:any)=>typeof value==='number'&&Number.isFinite(value))
      const overall_score=hasAllMetrics
        ? m.avg_quality_proxy*0.30+m.avg_relevance_proxy*0.25+m.avg_completeness_proxy*0.25+m.avg_formatting_proxy*0.20
        : null
      return {...m,overall_score}
    })
    return rows.sort((a:any,b:any)=>{
      if(a.overall_score===null&&b.overall_score!==null)return 1
      if(a.overall_score!==null&&b.overall_score===null)return -1
      if(a.overall_score!==null&&b.overall_score!==null&&a.overall_score!==b.overall_score)return b.overall_score-a.overall_score
      return (b.avg_relevance_proxy??-1)-(a.avg_relevance_proxy??-1)
    })
  },[analytics])

  const renderResult=(r:Result)=><div key={r.evaluation_id} className="panel p-4 min-w-0 flex flex-col gap-3">
    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-semibold text-sm leading-snug break-all">{r.model_name}</div><div className="text-[11px] muted mt-1 break-all">{r.model_id}</div></div><span className={`text-[11px] rounded-full px-2 py-1 shrink-0 ${r.status==='success'?'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300':'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'}`}>{r.status==='success'?'Completed':'Failed'}</span></div>
    {r.status==='success'?<><div className="response-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{r.response||''}</ReactMarkdown></div><div className="border-t border-black/10 dark:border-white/10 pt-3 grid grid-cols-2 gap-2 text-xs"><div className="muted flex items-center gap-1"><Clock3 size={13}/> {Math.round(r.latency_ms||0)} ms</div><div className="muted">{r.usage?.completion_tokens??'—'} output tokens</div><div className="muted">Quality proxy: {r.metrics?.quality_proxy??'—'}</div><div className="muted">Relevance proxy: {r.metrics?.relevance_proxy??'—'}</div><div className="muted">Completeness proxy: {r.metrics?.completeness_proxy??'—'}</div><div className="muted">Formatting proxy: {r.metrics?.formatting_proxy??'—'}</div><div className="muted">Reasoning / hallucination: Not measured</div></div><div className="flex items-center justify-between"><span className="text-xs muted">Rate this response</span><div className="flex gap-1">{[1,2,3,4,5].map(n=><button key={n} aria-label={`Rate ${n} out of 5`} onClick={()=>saveRating(r.evaluation_id,n)} className={`text-sm px-1 ${((rating[r.evaluation_id])||0)>=n?'text-amber-500':'text-gray-400'}`}>★</button>)}</div></div></>:<div className="text-sm text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-950/30 rounded-lg p-3">{r.error||'The provider did not return a response.'}</div>}
  </div>

  return <div className="app-shell">
    <div className={`mobile-overlay ${sidebarOpen?'show':''}`} onClick={()=>setSidebarOpen(false)} />
    <aside className={`sidebar ${collapsed?'collapsed':''} ${sidebarOpen?'mobile-open':''}`}>
      <div className="h-16 flex items-center justify-between px-4 border-b border-black/5 dark:border-white/10"><div className="flex items-center gap-3 min-w-0"><div className="w-9 h-9 rounded-xl bg-[#24252b] dark:bg-white text-white dark:text-black flex items-center justify-center"><Bot size={20}/></div>{!collapsed&&<div className="font-semibold text-sm leading-tight">Model Playground<span className="block text-[10px] font-normal muted">FREE MODEL LAB</span></div>}</div><button className="p-1 muted hidden md:block" onClick={()=>setCollapsed(!collapsed)} title="Collapse sidebar">{collapsed?<ChevronRight size={18}/>:<ChevronLeft size={18}/>}</button><button className="p-1 muted md:hidden" onClick={()=>setSidebarOpen(false)}><X size={18}/></button></div>
      <div className="p-3"><button onClick={newChat} className="w-full flex items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/10 p-2.5 text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5"><Plus size={17}/>{!collapsed&&'New comparison'}</button></div>
      <nav className="px-3 space-y-1">{nav.map(item=><button key={item.id} onClick={()=>go(item.id)} title={collapsed?item.label:undefined} className={`nav-item ${page===item.id?'active':''} ${collapsed?'justify-center':''}`}><item.icon size={18}/>{!collapsed&&item.label}</button>)}</nav>
      {!collapsed&&<div className="px-4 pt-7 pb-2 flex items-center justify-between"><span className="text-[11px] font-semibold tracking-wider muted uppercase">Recent chats</span><button onClick={()=>go('history')} className="text-[11px] muted">View all</button></div>}
      {!collapsed&&<div className="px-2 overflow-y-auto flex-1">{conversations.slice(0,9).map(c=><button key={c.id} onClick={()=>openConversation(c.id)} className={`w-full text-left px-3 py-2 rounded-lg text-[13px] truncate muted hover:bg-black/5 dark:hover:bg-white/5 ${conversationId===c.id?'bg-black/5 dark:bg-white/5':''}`}>{c.title}</button>)}</div>}
      <div className="p-3 mt-auto border-t border-black/5 dark:border-white/10">{!collapsed&&<div className="text-xs muted flex items-center gap-2"><span className={`w-2 h-2 rounded-full ${apiConfigured?'bg-emerald-500':'bg-amber-500'}`}/>{apiConfigured?'API configured':'Add OpenRouter API key'}</div>}<div className="text-[10px] muted mt-1">{!collapsed?'Local-first • SQLite storage':''}</div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="flex items-center gap-3"><button className="p-1 muted" onClick={()=>setSidebarOpen(true)}><Menu size={20}/></button><div className="font-semibold text-sm">{nav.find(n=>n.id===page)?.label||'Playground'}</div>{page==='playground'&&conversationId&&<span className="text-xs muted hidden sm:inline">· Conversation</span>}</div><div className="flex items-center gap-2"><span className="hidden sm:flex items-center gap-1 text-xs muted"><ShieldCheck size={14}/> Free models only</span><button className="btn-secondary !p-2" onClick={()=>setTheme(theme==='dark'?'light':theme==='light'?'system':'dark')} title={`Theme: ${theme}`}>{dark?<Moon size={17}/>:<Sun size={17}/>}</button><button className="btn-secondary !p-2" onClick={()=>go('settings')} title="Settings"><Settings size={17}/></button></div></header>
      <section className="content">
        {(error||notice)&&<div role="alert" className={`mb-4 rounded-xl px-4 py-3 text-sm flex items-start justify-between gap-3 ${error?'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200':'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200'}`}><span>{error||notice}</span><button onClick={()=>{setError('');setNotice('')}}><X size={16}/></button></div>}
        {page==='home'&&<div className="max-w-5xl mx-auto pt-5 md:pt-12"><div className="text-center mb-10"><div className="mx-auto w-14 h-14 rounded-2xl bg-[#25262d] dark:bg-white text-white dark:text-black flex items-center justify-center mb-5"><Sparkles size={27}/></div><h1 className="text-3xl md:text-4xl font-semibold tracking-tight">One prompt. Multiple perspectives.</h1><p className="muted mt-3 text-base">Compare free AI models side by side, evaluate their responses, and discover what works best.</p><div className="flex justify-center gap-2 mt-5 flex-wrap"><span className="text-xs rounded-full px-3 py-1.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{models.length} free models discovered</span><span className="text-xs rounded-full px-3 py-1.5 bg-black/5 dark:bg-white/10 muted">Up to 12 per run</span><span className="text-xs rounded-full px-3 py-1.5 bg-black/5 dark:bg-white/10 muted">Multi-turn conversations</span></div></div>
          <div className="panel p-4 md:p-5 max-w-3xl mx-auto"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();go('playground')}}} placeholder="Ask anything… e.g. Explain Java inheritance with a real-world example" rows={3} className="w-full resize-y outline-none bg-transparent text-[15px] leading-relaxed"/><div className="flex items-center justify-between gap-3 mt-3"><button onClick={()=>{setPage('playground');setMobileModelPicker(true)}} className="btn-secondary text-xs flex items-center gap-2"><Layers3 size={15}/>{selected.length} models selected <ChevronDown size={13}/></button><button className="btn-primary flex items-center gap-2" onClick={()=>go('playground')}><span>Open playground</span><ChevronRight size={16}/></button></div></div>
          <div className="grid sm:grid-cols-3 gap-3 mt-7 max-w-3xl mx-auto">{[{icon:Layers3,title:'Compare models',desc:'Run several free LLMs in parallel.'},{icon:Activity,title:'Evaluate responses',desc:'Inspect speed, structure and relevance.'},{icon:BarChart3,title:'Track performance',desc:'Build a leaderboard from your own runs.'}].map(x=><div className="panel p-4" key={x.title}><x.icon size={19} className="mb-3 muted"/><div className="font-semibold text-sm">{x.title}</div><p className="muted text-xs mt-1 leading-relaxed">{x.desc}</p></div>)}</div>
        </div>}

        {page==='playground'&&<div className="max-w-[1500px] mx-auto"><div className="flex flex-wrap items-center justify-between gap-3 mb-5"><div><h1 className="text-xl font-semibold">Model comparison</h1><p className="muted text-sm mt-1">Select one or more free models, then send a prompt.</p></div><button className="btn-secondary text-sm flex items-center gap-2" onClick={newChat}><Plus size={15}/> New conversation</button></div>
          <div className="panel p-4 mb-4"><div className="flex items-center justify-between gap-3 mb-3"><div className="font-semibold text-sm flex items-center gap-2"><Layers3 size={16}/> Selected models <span className="muted font-normal">({selected.length}/12)</span></div><div className="flex gap-2"><button onClick={()=>setSelected(models.slice(0,Math.min(4,models.length)).map(m=>m.id))} className="text-xs muted">Select first 4</button><button onClick={()=>setSelected([])} className="text-xs muted">Clear</button></div></div>
            <div className="flex flex-wrap gap-2">{selectedModels.map(m=><button key={m.id} onClick={()=>toggleModel(m.id)} className="flex items-center gap-2 border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg px-3 py-2 text-xs"><Check size={13} className="text-emerald-600"/><span className="max-w-[180px] truncate">{m.name}</span><X size={13} className="muted"/></button>)}{!selected.length&&<span className="text-xs muted py-2">No models selected yet.</span>}</div>
            <button onClick={()=>setMobileModelPicker(!mobileModelPicker)} className="mt-3 text-xs flex items-center gap-1 muted"><SlidersHorizontal size={14}/>{mobileModelPicker?'Hide model catalogue':'Browse free model catalogue'}<ChevronDown size={13}/></button>
            {mobileModelPicker&&<div className="mt-3 border-t border-black/10 dark:border-white/10 pt-3"><div className="relative mb-3"><Search size={15} className="absolute left-3 top-2.5 muted"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search free models" className="input-surface rounded-lg pl-9 pr-3 py-2 text-sm w-full outline-none"/></div><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto">{filteredModels.map(m=><button key={m.id} onClick={()=>toggleModel(m.id)} className={`text-left rounded-lg border p-3 ${selected.includes(m.id)?'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30':'border-black/10 dark:border-white/10'}`}><div className="flex justify-between gap-2"><span className="text-xs font-semibold">{m.name}</span>{selected.includes(m.id)?<Check size={14}/>:<Plus size={14} className="muted"/>}</div><div className="text-[10px] muted mt-1 break-all">{m.id}</div><div className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-2">$0 · Free variant</div></button>)}</div>{!models.length&&!modelsLoading&&<p className="text-xs muted">No models returned. Check your API key and connection.</p>}</div>}
          </div>
          {turns.length>0&&<div className="space-y-6 mb-6">{turns.map((turn,i)=><div key={`${i}-${turn.prompt}`}><div className="flex justify-end mb-3"><div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#e9e9ee] dark:bg-[#292a31] px-4 py-3 text-sm whitespace-pre-wrap">{turn.prompt}</div></div><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{turn.results.map(renderResult)}</div></div>)}</div>}
          {turns.length===0&&<div className="panel p-7 text-center mb-5"><Sparkles size={24} className="mx-auto muted mb-3"/><div className="font-semibold">Your comparison starts here</div><p className="muted text-sm mt-1">Choose your models and send a prompt. Responses will appear together on this page.</p></div>}
          <div className="panel p-4 md:sticky md:bottom-2 shadow-lg shadow-black/5"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}}} placeholder="Message your selected models… (Enter to send, Shift + Enter for new line)" rows={3} className="w-full resize-y outline-none bg-transparent text-sm leading-relaxed"/><div className="flex flex-wrap items-center justify-between gap-3 mt-3"><div className="flex items-center gap-3 text-xs muted"><label className="flex items-center gap-1">Temp <input type="number" min="0" max="2" step="0.1" value={temperature} onChange={e=>setTemperature(Math.min(2,Math.max(0,Number(e.target.value))))} className="input-surface rounded-md w-14 px-1.5 py-1"/></label><label className="flex items-center gap-1">Max tokens <select value={maxTokens} onChange={e=>setMaxTokens(Number(e.target.value))} className="input-surface rounded-md px-1.5 py-1"><option>256</option><option>512</option><option>1024</option><option>1536</option><option>2048</option><option>4096</option><option>8192</option></select></label></div><button onClick={send} disabled={busy||!prompt.trim()} className="btn-primary flex items-center gap-2 disabled:opacity-50">{busy?<><Loader2 size={16} className="animate-spin"/> Comparing…</>:<><Send size={15}/> Send to {selected.length} {selected.length===1?'model':'models'}</>}</button></div></div>
          <p className="text-[11px] muted mt-3 text-center">Responses are generated by third-party providers. Do not submit passwords, secrets or sensitive personal information.</p>
        </div>}

        {page==='models'&&<div className="max-w-6xl mx-auto"><div className="flex items-center justify-between gap-3 mb-5"><div><h1 className="text-xl font-semibold">Free model explorer</h1><p className="muted text-sm mt-1">Live catalogue from OpenRouter. Paid model variants are filtered out.</p></div><button className="btn-secondary text-xs flex gap-2 items-center" onClick={loadModels}><Activity size={14}/> Refresh</button></div><div className="relative mb-4"><Search size={16} className="absolute left-3 top-3 muted"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search models by name or ID" className="input-surface rounded-xl w-full pl-10 pr-4 py-3 outline-none text-sm"/></div>{modelsLoading?<div className="panel p-8 text-center"><Loader2 className="animate-spin mx-auto"/></div>:<div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{filteredModels.map(m=><div className="panel p-4" key={m.id}><div className="flex justify-between gap-3"><div className="font-semibold text-sm">{m.name}</div><span className="text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 rounded-full px-2 py-1 h-fit">FREE</span></div><div className="text-[11px] muted mt-1 break-all">{m.id}</div><p className="text-xs muted mt-3 line-clamp-3">{m.description||'No description supplied by provider.'}</p><div className="text-xs muted mt-3">Context: {m.context_length?.toLocaleString()||'Not specified'} tokens</div><button onClick={()=>{toggleModel(m.id);setPage('playground')}} className="btn-secondary text-xs mt-4">{selected.includes(m.id)?'Remove from selection':'Add to comparison'}</button></div>)}</div>}</div>}

        {page==='analytics'&&<div className="max-w-6xl mx-auto">
          <div className="mb-5">
            <h1 className="text-xl font-semibold">Analytics overview</h1>
            <p className="muted text-sm mt-1">Insights calculated from your locally stored successful evaluation runs.</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            {[{label:'Total evaluations',value:analytics?.total_evaluations??0,icon:Activity},{label:'Successful',value:analytics?.successful_evaluations??0,icon:Check},{label:'Conversations',value:analytics?.conversations??0,icon:MessageSquare},{label:'Avg. latency',value:averageLatency?`${averageLatency} ms`:'—',icon:Clock3}].map(x=><div className="panel p-4" key={x.label}><x.icon size={17} className="muted mb-3"/><div className="text-2xl font-semibold">{x.value}</div><div className="text-xs muted mt-1">{x.label}</div></div>)}
          </div>
          <div className="panel p-4 mb-4">
            <div className="font-semibold text-sm mb-4">Successful evaluations by model</div>
            {analytics?.leaderboard?.length?<div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={analytics.leaderboard} margin={{top:8,right:10,left:-18,bottom:45}}><CartesianGrid strokeDasharray="3 3" vertical={false} opacity={.25}/><XAxis dataKey="model_name" tick={{fontSize:10}} angle={-25} textAnchor="end" interval={0}/><YAxis tick={{fontSize:11}} allowDecimals={false}/><Tooltip/><Bar dataKey="runs" fill="#7c83dc" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>:<p className="muted text-sm py-10 text-center">No successful evaluation data yet. Run a comparison to populate analytics.</p>}
          </div>
          <div className="panel p-4">
            <div className="font-semibold text-sm mb-3">Performance summary</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="muted text-xs"><tr className="text-left border-b border-black/10 dark:border-white/10">
                  <th className="py-2 pr-3">Model</th><th className="pr-3">Successful runs</th><th className="pr-3">Avg latency</th><th className="pr-3">Human rating</th><th className="pr-3">Quality proxy</th><th className="pr-3">Relevance proxy</th><th className="pr-3">Completeness proxy</th><th className="pr-3">Formatting proxy</th><th className="pr-3">Words/sec</th><th>Avg response words</th>
                </tr></thead>
                <tbody>{(analytics?.leaderboard||[]).map((m:any)=><tr key={m.model_id} className="border-b border-black/5 dark:border-white/5">
                  <td className="py-3 pr-4"><div className="font-medium">{m.model_name}</div><div className="text-[10px] muted">{m.model_id}</div></td>
                  <td className="pr-3">{m.runs}</td><td className="pr-3">{m.avg_latency_ms??'—'} ms</td><td className="pr-3">{m.avg_rating??'Not rated'}</td><td className="pr-3">{m.avg_quality_proxy??'—'}</td><td className="pr-3">{m.avg_relevance_proxy??'—'}</td><td className="pr-3">{m.avg_completeness_proxy??'—'}</td><td className="pr-3">{m.avg_formatting_proxy??'—'}</td><td className="pr-3">{m.avg_words_per_second??'—'}</td><td>{m.avg_response_length_words??'—'}</td>
                </tr>)}</tbody>
              </table>
            </div>
            <p className="text-xs muted mt-3">Proxy metrics are heuristic signals, not independently verified measures of factuality or reasoning.</p>
          </div>
        </div>}

        {page==='leaderboard'&&<div className="max-w-6xl mx-auto">
          <div className="mb-5">
            <h1 className="text-xl font-semibold">Model leaderboard</h1>
            <p className="muted text-sm mt-1">Models ranked by the approved weighted score, using successful evaluations only.</p>
          </div>
          <div className="panel p-4 mb-4">
            <div className="font-semibold text-sm mb-2">Overall score (out of 100)</div>
            <p className="muted text-xs leading-relaxed">Quality 30% · Relevance 25% · Completeness 25% · Formatting 20%. Human rating is shown separately and does not affect the score.</p>
            <p className="muted text-xs mt-2">A score is shown only when all four proxy averages are available. Missing metrics are not treated as zero.</p>
          </div>
          <div className="panel p-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="muted text-xs"><tr className="text-left border-b border-black/10 dark:border-white/10">
                  <th className="py-2 pr-3">Rank</th><th className="pr-3">Model</th><th className="pr-3">Overall score</th><th className="pr-3">Quality 30%</th><th className="pr-3">Relevance 25%</th><th className="pr-3">Completeness 25%</th><th className="pr-3">Formatting 20%</th><th className="pr-3">Human rating</th><th className="pr-3">Successful runs</th><th>Avg latency</th>
                </tr></thead>
                <tbody>{leaderboardRows.map((m:any,index:number)=><tr key={m.model_id} className="border-b border-black/5 dark:border-white/5">
                  <td className="py-3 pr-3 font-semibold">{m.overall_score===null?'—':index+1}</td>
                  <td className="pr-3 min-w-[180px]"><div className="font-medium">{m.model_name}</div><div className="text-[10px] muted break-all">{m.model_id}</div></td>
                  <td className="pr-3 font-semibold">{m.overall_score===null?'—':m.overall_score.toFixed(1)}</td>
                  <td className="pr-3">{m.avg_quality_proxy??'—'}</td><td className="pr-3">{m.avg_relevance_proxy??'—'}</td><td className="pr-3">{m.avg_completeness_proxy??'—'}</td><td className="pr-3">{m.avg_formatting_proxy??'—'}</td><td className="pr-3">{m.avg_rating??'Not rated'}</td><td className="pr-3">{m.runs}</td><td>{m.avg_latency_ms==null?'—':`${m.avg_latency_ms} ms`}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {!leaderboardRows.length&&<p className="muted text-sm py-8 text-center">No successful evaluation data yet. Run a comparison to build the leaderboard.</p>}
            <p className="text-xs muted mt-3">The proxy metrics are heuristic estimates, not verified factuality, reasoning, or hallucination measurements. Human ratings are displayed separately.</p>
          </div>
        </div>}

        {page==='history'&&<div className="max-w-5xl mx-auto"><div className="mb-5"><h1 className="text-xl font-semibold">Conversation history</h1><p className="muted text-sm mt-1">Reopen a conversation to continue prompting the same models.</p></div><div className="panel divide-y divide-black/5 dark:divide-white/10">{conversations.map(c=><div key={c.id} className="flex items-center gap-3 p-4"><button className="flex-1 text-left min-w-0" onClick={()=>openConversation(c.id)}><div className="font-medium text-sm truncate">{c.title}</div><div className="text-xs muted mt-1">{c.message_count} messages · {new Date(c.updated_at).toLocaleString()}</div></button><button onClick={()=>openConversation(c.id)} className="btn-secondary text-xs">Open</button><button onClick={()=>removeConversation(c.id)} className="p-2 muted" title="Delete"><Trash2 size={16}/></button></div>)}{!conversations.length&&<div className="p-10 text-center muted text-sm">Your conversations will appear here.</div>}</div></div>}

        {page==='settings'&&<div className="max-w-3xl mx-auto"><div className="mb-5"><h1 className="text-xl font-semibold">Settings</h1><p className="muted text-sm mt-1">Customize the interface and manage local configuration.</p></div><div className="panel p-5 mb-4"><div className="font-semibold text-sm">Appearance</div><p className="muted text-xs mt-1 mb-4">Choose how the playground looks.</p><div className="grid grid-cols-3 gap-2">{(['system','light','dark'] as const).map(t=><button key={t} onClick={()=>setTheme(t)} className={`rounded-xl border p-3 text-sm capitalize ${theme===t?'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40':'border-black/10 dark:border-white/10'}`}>{t==='system'?<ChevronsUpDown size={18} className="mx-auto mb-2"/>:t==='light'?<Sun size={18} className="mx-auto mb-2"/>:<Moon size={18} className="mx-auto mb-2"/>}{t}</button>)}</div></div><div className="panel p-5 mb-4"><div className="font-semibold text-sm">Typography</div><p className="muted text-xs mt-1 mb-4">Adjust the interface text size.</p><div className="flex items-center gap-4"><span className="text-xs muted">Small</span><input type="range" min="90" max="115" step="5" value={fontScale} onChange={e=>setFontScale(Number(e.target.value))} className="flex-1"/><span className="text-xs muted">Large</span><span className="text-xs font-semibold w-10">{fontScale}%</span></div></div><div className="panel p-5 mb-4"><div className="font-semibold text-sm">OpenRouter connection</div><p className="muted text-xs mt-1">Your API key is kept on the backend and is never sent to the browser.</p><div className="flex items-center gap-2 mt-4 text-sm"><span className={`w-2.5 h-2.5 rounded-full ${apiConfigured?'bg-emerald-500':'bg-amber-500'}`}/>{apiConfigured?'API key detected':'API key not configured'}</div><p className="text-xs muted mt-3">Add <code>OPENROUTER_API_KEY</code> to <code>backend/.env</code>, then restart FastAPI. Never paste the key into this page or commit it to GitHub.</p><button onClick={()=>{loadModels();request<any>('/api/health').then(x=>setApiConfigured(x.api_key_configured)).catch(()=>{})}} className="btn-secondary text-xs mt-3">Check connection</button></div><div className="panel p-5"><div className="font-semibold text-sm">Data and backups</div><p className="muted text-xs mt-1 mb-4">Download your evaluation history.</p><div className="flex flex-wrap gap-2"><button onClick={()=>downloadExport('json')} className="btn-secondary text-xs flex items-center gap-2"><Download size={14}/> Export JSON backup</button><button onClick={()=>downloadExport('csv')} className="btn-secondary text-xs flex items-center gap-2"><Download size={14}/> Export CSV</button><label className="btn-secondary text-xs flex items-center gap-2 cursor-pointer"><ExternalLink size={14}/> Import JSON backup<input type="file" accept="application/json,.json" className="hidden" onChange={e=>{importBackup(e.target.files?.[0]||null);e.currentTarget.value=''}}/></label></div></div></div>}
      </section>
    </main>
  </div>
}
