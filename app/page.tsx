'use client'

import { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import {
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  triggerScheduleNow,
  cronToHuman,
  useScheduler,
  type Schedule,
  type ExecutionLog,
} from '@/lib/scheduler'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  FiBarChart2,
  FiTrendingUp,
  FiMail,
  FiSettings,
  FiClock,
  FiCheckCircle,
  FiAlertCircle,
  FiPlay,
  FiPause,
  FiRefreshCw,
  FiChevronDown,
  FiChevronUp,
  FiSearch,
  FiX,
  FiPlus,
  FiCalendar,
  FiActivity,
  FiGrid,
  FiList,
} from 'react-icons/fi'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const ORCHESTRATOR_ID = '6995bbd330dee8e278c88e5e'
const SCHEDULE_ID = '6995bbd8399dfadeac37a03b'

const AGENTS = [
  { id: '6995bbd330dee8e278c88e5e', name: 'Stock Analysis Orchestrator', role: 'Manager' },
  { id: '6995bbaadea56c5fb91a34c0', name: 'Market Research Agent', role: 'Research' },
  { id: '6995bbbfd207934008243f20', name: 'Report & Email Agent', role: 'Delivery' },
]

const LS_STOCKS_KEY = 'stockpulse_stocks'
const LS_EMAIL_KEY = 'stockpulse_email'
const LS_TIME_KEY = 'stockpulse_time'
const LS_TZ_KEY = 'stockpulse_tz'
const LS_HISTORY_KEY = 'stockpulse_history'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface OrchestratorResult {
  workflow_status?: string
  stocks_analyzed?: string[]
  research_complete?: boolean
  report_sent?: boolean
  recipient_email?: string
  delivery_timestamp?: string
  summary?: string
  errors?: string[]
}

interface ReportEntry {
  id: string
  date: string
  stocks: string[]
  status: 'delivered' | 'failed'
  summary: string
  fullResult: OrchestratorResult
  email: string
}

interface StatusMessage {
  type: 'success' | 'error'
  text: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-medium text-sm mt-3 mb-1 tracking-wider text-foreground">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-medium text-base mt-3 mb-1 tracking-wider text-foreground">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-medium text-lg mt-4 mb-2 font-serif tracking-wider text-foreground">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed text-secondary-foreground">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed text-secondary-foreground">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed text-secondary-foreground">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-medium text-foreground">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

function formatTimestamp(ts: string | undefined) {
  if (!ts) return 'N/A'
  try {
    const d = new Date(ts)
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return ts
  }
}

function formatTime(ts: string | undefined) {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  } catch {
    return ts
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ActivityPanel({
  isProcessing,
  lastThinkingMessage,
  activeAgentName,
  events,
  isConnected,
}: {
  isProcessing: boolean
  lastThinkingMessage: string | null
  activeAgentName: string | null
  events: Array<{ event_type: string; message: string; timestamp: string; agent_name?: string; status: string }>
  isConnected: boolean
}) {
  const recentEvents = events.slice(-8).reverse()

  return (
    <Card className="border-border bg-card rounded-none">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-xs font-sans font-medium tracking-wider uppercase text-muted-foreground">
            Agent Activity
          </CardTitle>
          <div className="flex items-center gap-2">
            {isConnected && (
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500" />
            )}
            {isProcessing && (
              <Badge variant="outline" className="text-xs rounded-none border-primary/40 text-primary font-sans">
                Processing
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {isProcessing && lastThinkingMessage && (
          <div className="mb-4 p-3 bg-secondary/50 border border-border">
            <div className="flex items-start gap-2">
              <FiActivity className="w-3.5 h-3.5 text-primary mt-0.5 flex-shrink-0" />
              <div className="min-w-0">
                {activeAgentName && (
                  <span className="text-xs font-medium text-primary tracking-wider block mb-1">
                    {activeAgentName}
                  </span>
                )}
                <p className="text-xs text-muted-foreground leading-relaxed break-words">
                  {lastThinkingMessage.length > 200
                    ? lastThinkingMessage.substring(0, 200) + '...'
                    : lastThinkingMessage}
                </p>
              </div>
            </div>
          </div>
        )}

        {isProcessing && !lastThinkingMessage && (
          <div className="mb-4 space-y-2">
            <Skeleton className="h-3 w-3/4 rounded-none" />
            <Skeleton className="h-3 w-1/2 rounded-none" />
          </div>
        )}

        {recentEvents.length > 0 ? (
          <ScrollArea className="h-[180px]">
            <div className="space-y-2 pr-3">
              {recentEvents.map((ev, idx) => (
                <div key={idx} className="flex items-start gap-2 py-1.5 border-b border-border/50 last:border-0">
                  <span
                    className={`mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0 ${ev.status === 'completed' || ev.status === 'success' ? 'bg-green-500' : ev.status === 'failed' ? 'bg-destructive' : 'bg-primary/60'}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground truncate">
                      {ev.agent_name && (
                        <span className="text-foreground/70 font-medium">{ev.agent_name}: </span>
                      )}
                      {ev.message?.substring(0, 100) ?? ev.event_type}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        ) : (
          <p className="text-xs text-muted-foreground tracking-wider">
            {isProcessing ? 'Awaiting agent events...' : 'No recent activity'}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function TickerChip({
  ticker,
  onRemove,
}: {
  ticker: string
  onRemove: () => void
}) {
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-secondary border border-border text-sm font-mono tracking-wider text-foreground">
      {ticker}
      <button
        onClick={onRemove}
        className="text-muted-foreground hover:text-destructive transition-colors"
        aria-label={`Remove ${ticker}`}
      >
        <FiX className="w-3 h-3" />
      </button>
    </span>
  )
}

function DeliveryBadge({ result }: { result: OrchestratorResult | null }) {
  if (!result) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <FiClock className="w-4 h-4" />
        <span className="text-sm font-sans tracking-wider">Scheduled for 7:00 AM ET</span>
      </div>
    )
  }

  if (result.report_sent) {
    return (
      <div className="flex items-center gap-2 text-green-500">
        <FiCheckCircle className="w-4 h-4" />
        <span className="text-sm font-sans tracking-wider">
          Delivered {result.delivery_timestamp ? formatTime(result.delivery_timestamp) : ''}
        </span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 text-destructive">
      <FiAlertCircle className="w-4 h-4" />
      <span className="text-sm font-sans tracking-wider">Delivery Failed</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Page Component
// ---------------------------------------------------------------------------
export default function Page() {
  // Navigation
  const [activeScreen, setActiveScreen] = useState<'dashboard' | 'history' | 'settings'>('dashboard')

  // Sample data toggle
  const [showSample, setShowSample] = useState(false)

  // Portfolio state
  const [stocks, setStocks] = useState<string[]>([])
  const [email, setEmail] = useState('')
  const [deliveryHour, setDeliveryHour] = useState('7')
  const [deliveryMinute, setDeliveryMinute] = useState('00')
  const [timezone, setTimezone] = useState('America/New_York')

  // Analysis state
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [latestResult, setLatestResult] = useState<OrchestratorResult | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)

  // Report history
  const [reportHistory, setReportHistory] = useState<ReportEntry[]>([])
  const [expandedReport, setExpandedReport] = useState<string | null>(null)
  const [historySearch, setHistorySearch] = useState('')
  const [historyRange, setHistoryRange] = useState('30')

  // Settings
  const [tickerInput, setTickerInput] = useState('')
  const [settingsMessage, setSettingsMessage] = useState<StatusMessage | null>(null)

  // Scheduler
  const scheduler = useScheduler()
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([])
  const [scheduleLogsLoading, setScheduleLogsLoading] = useState(false)
  const [scheduleStatus, setScheduleStatus] = useState<StatusMessage | null>(null)

  // Agent activity
  const [sessionId, setSessionId] = useState<string | null>(null)
  const agentActivity = useLyzrAgentEvents(sessionId)

  // Mounted ref for hydration safety
  const [mounted, setMounted] = useState(false)
  const [currentDate, setCurrentDate] = useState('')

  // ---------------------------------------------------------------------------
  // Load persisted data on mount
  // ---------------------------------------------------------------------------
  useEffect(() => {
    setMounted(true)
    setCurrentDate(
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    )

    try {
      const savedStocks = localStorage.getItem(LS_STOCKS_KEY)
      if (savedStocks) setStocks(JSON.parse(savedStocks))
      const savedEmail = localStorage.getItem(LS_EMAIL_KEY)
      if (savedEmail) setEmail(savedEmail)
      const savedTime = localStorage.getItem(LS_TIME_KEY)
      if (savedTime) {
        const parsed = JSON.parse(savedTime)
        setDeliveryHour(parsed.hour ?? '7')
        setDeliveryMinute(parsed.minute ?? '00')
      }
      const savedTz = localStorage.getItem(LS_TZ_KEY)
      if (savedTz) setTimezone(savedTz)
      const savedHistory = localStorage.getItem(LS_HISTORY_KEY)
      if (savedHistory) setReportHistory(JSON.parse(savedHistory))
    } catch {
      // Silently ignore localStorage errors
    }
  }, [])

  // Load schedules on mount
  useEffect(() => {
    scheduler.fetchSchedules()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------------------------------------------------------------------
  // Persistence helpers
  // ---------------------------------------------------------------------------
  const persistStocks = useCallback((s: string[]) => {
    setStocks(s)
    try {
      localStorage.setItem(LS_STOCKS_KEY, JSON.stringify(s))
    } catch {}
  }, [])

  const persistHistory = useCallback((h: ReportEntry[]) => {
    setReportHistory(h)
    try {
      localStorage.setItem(LS_HISTORY_KEY, JSON.stringify(h))
    } catch {}
  }, [])

  // ---------------------------------------------------------------------------
  // Run Analysis
  // ---------------------------------------------------------------------------
  const runAnalysis = useCallback(async () => {
    if (stocks.length === 0) {
      setAnalysisError('Please add stocks in Settings before running analysis.')
      return
    }
    if (!email) {
      setAnalysisError('Please set a recipient email in Settings.')
      return
    }

    setAnalysisLoading(true)
    setAnalysisError(null)
    setLatestResult(null)

    agentActivity.reset()
    agentActivity.setProcessing(true)

    try {
      const todayStr = new Date().toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
      const result = await callAIAgent(
        `Analyze the following stocks: ${stocks.join(', ')}. Send the report to ${email}. Today's date is ${todayStr}.`,
        ORCHESTRATOR_ID
      )

      if (result.session_id) {
        setSessionId(result.session_id)
      }

      if (result.success) {
        const data: OrchestratorResult = result?.response?.result ?? {}
        setLatestResult(data)

        const entry: ReportEntry = {
          id: generateId(),
          date: new Date().toISOString(),
          stocks: Array.isArray(data?.stocks_analyzed) ? data.stocks_analyzed : [...stocks],
          status: data?.report_sent ? 'delivered' : 'failed',
          summary: data?.summary ?? 'Analysis completed.',
          fullResult: data,
          email: data?.recipient_email ?? email,
        }
        persistHistory([entry, ...reportHistory])
      } else {
        setAnalysisError(result.error ?? 'Analysis failed. Please try again.')
      }
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unexpected error during analysis.')
    } finally {
      setAnalysisLoading(false)
      agentActivity.setProcessing(false)
    }
  }, [stocks, email, reportHistory, agentActivity, persistHistory])

  // ---------------------------------------------------------------------------
  // Schedule management
  // ---------------------------------------------------------------------------
  const loadScheduleLogs = useCallback(async () => {
    setScheduleLogsLoading(true)
    try {
      const result = await getScheduleLogs(SCHEDULE_ID, { limit: 10 })
      if (result.success) {
        setScheduleLogs(Array.isArray(result.executions) ? result.executions : [])
      }
    } catch {}
    setScheduleLogsLoading(false)
  }, [])

  const handleToggleSchedule = useCallback(
    async (schedule: Schedule) => {
      setScheduleStatus(null)
      if (schedule.is_active) {
        const result = await pauseSchedule(schedule.id)
        if (result.success) {
          setScheduleStatus({ type: 'success', text: 'Schedule paused.' })
        } else {
          setScheduleStatus({ type: 'error', text: result.error ?? 'Failed to pause schedule.' })
        }
      } else {
        const result = await resumeSchedule(schedule.id)
        if (result.success) {
          setScheduleStatus({ type: 'success', text: 'Schedule resumed.' })
        } else {
          setScheduleStatus({ type: 'error', text: result.error ?? 'Failed to resume schedule.' })
        }
      }
      await scheduler.fetchSchedules()
    },
    [scheduler]
  )

  const handleTriggerNow = useCallback(async () => {
    setScheduleStatus(null)
    const result = await triggerScheduleNow(SCHEDULE_ID)
    if (result.success) {
      setScheduleStatus({ type: 'success', text: 'Schedule triggered. Check logs for results.' })
    } else {
      setScheduleStatus({ type: 'error', text: result.error ?? 'Failed to trigger schedule.' })
    }
    await scheduler.fetchSchedules()
  }, [scheduler])

  // ---------------------------------------------------------------------------
  // Save Settings
  // ---------------------------------------------------------------------------
  const handleSaveSettings = useCallback(() => {
    try {
      localStorage.setItem(LS_STOCKS_KEY, JSON.stringify(stocks))
      localStorage.setItem(LS_EMAIL_KEY, email)
      localStorage.setItem(LS_TIME_KEY, JSON.stringify({ hour: deliveryHour, minute: deliveryMinute }))
      localStorage.setItem(LS_TZ_KEY, timezone)
      setSettingsMessage({ type: 'success', text: 'Settings saved successfully.' })
    } catch {
      setSettingsMessage({ type: 'error', text: 'Failed to save settings.' })
    }
    setTimeout(() => setSettingsMessage(null), 4000)
  }, [stocks, email, deliveryHour, deliveryMinute, timezone])

  const addTicker = useCallback(() => {
    const val = tickerInput.trim().toUpperCase()
    if (val && !stocks.includes(val)) {
      persistStocks([...stocks, val])
    }
    setTickerInput('')
  }, [tickerInput, stocks, persistStocks])

  const removeTicker = useCallback(
    (ticker: string) => {
      persistStocks(stocks.filter((s) => s !== ticker))
    },
    [stocks, persistStocks]
  )

  // ---------------------------------------------------------------------------
  // Sample data
  // ---------------------------------------------------------------------------
  const sampleResult: OrchestratorResult = {
    workflow_status: 'completed',
    stocks_analyzed: ['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'NVDA'],
    research_complete: true,
    report_sent: true,
    recipient_email: 'investor@example.com',
    delivery_timestamp: '2026-02-18T07:15:32Z',
    summary:
      'Daily stock analysis workflow completed successfully. 5 stocks researched across all 7 dimensions. Comprehensive HTML report formatted and delivered via Gmail.\n\n**Key Highlights:**\n- NVDA up 3.2% on AI chip demand surge\n- AAPL approaching $200 resistance level\n- MSFT steady ahead of Q2 earnings\n- GOOGL showing bullish MACD crossover\n- AMZN AWS revenue beat expectations',
    errors: [],
  }

  const sampleHistory: ReportEntry[] = [
    {
      id: 'sample1',
      date: '2026-02-18T07:15:32Z',
      stocks: ['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'NVDA'],
      status: 'delivered',
      summary:
        'Daily analysis complete. NVDA leads with 3.2% gain. All 5 stocks analyzed across 7 research dimensions.',
      fullResult: sampleResult,
      email: 'investor@example.com',
    },
    {
      id: 'sample2',
      date: '2026-02-17T07:12:18Z',
      stocks: ['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'NVDA'],
      status: 'delivered',
      summary:
        'Markets closed higher. Tech sector rally continues with MSFT leading at +2.1%. Earnings season in focus.',
      fullResult: { ...sampleResult, delivery_timestamp: '2026-02-17T07:12:18Z' },
      email: 'investor@example.com',
    },
    {
      id: 'sample3',
      date: '2026-02-14T07:08:45Z',
      stocks: ['AAPL', 'GOOGL', 'MSFT'],
      status: 'delivered',
      summary:
        'Pre-holiday session saw mixed signals. AAPL testing support at $195. GOOGL upgraded by Goldman Sachs.',
      fullResult: {
        ...sampleResult,
        stocks_analyzed: ['AAPL', 'GOOGL', 'MSFT'],
        delivery_timestamp: '2026-02-14T07:08:45Z',
      },
      email: 'investor@example.com',
    },
  ]

  const displayResult = showSample ? sampleResult : latestResult
  const displayHistory = showSample ? sampleHistory : reportHistory
  const displayStocks = showSample ? ['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'NVDA'] : stocks

  // History filtering
  const filteredHistory = displayHistory.filter((entry) => {
    const matchesSearch =
      !historySearch ||
      (Array.isArray(entry.stocks) &&
        entry.stocks.some((s) => s.toLowerCase().includes(historySearch.toLowerCase())))
    const matchesRange = (() => {
      if (historyRange === 'all') return true
      const days = parseInt(historyRange, 10)
      if (isNaN(days)) return true
      try {
        const entryDate = new Date(entry.date)
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - days)
        return entryDate >= cutoff
      } catch {
        return true
      }
    })()
    return matchesSearch && matchesRange
  })

  // Find current schedule
  const currentSchedule = Array.isArray(scheduler.schedules)
    ? scheduler.schedules.find((s) => s.id === SCHEDULE_ID)
    : undefined

  // ---------------------------------------------------------------------------
  // Loading state before mount
  // ---------------------------------------------------------------------------
  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="space-y-4 text-center">
          <Skeleton className="h-8 w-48 mx-auto rounded-none" />
          <Skeleton className="h-4 w-32 mx-auto rounded-none" />
        </div>
      </div>
    )
  }

  // ---------------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* ---- SIDEBAR ---- */}
      <aside className="w-60 flex-shrink-0 border-r border-border bg-card flex flex-col">
        {/* Logo */}
        <div className="px-6 py-6 border-b border-border">
          <h1 className="font-serif text-xl font-medium tracking-wider text-foreground">StockPulse</h1>
          <p className="text-xs text-muted-foreground tracking-wider mt-1 font-sans">Daily Intelligence</p>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-0.5">
          {[
            { key: 'dashboard' as const, label: 'Dashboard', icon: FiGrid },
            { key: 'history' as const, label: 'Report History', icon: FiList },
            { key: 'settings' as const, label: 'Settings', icon: FiSettings },
          ].map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                onClick={() => {
                  setActiveScreen(item.key)
                  if (item.key === 'settings') loadScheduleLogs()
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-sans tracking-wider transition-all duration-300 ${activeScreen === item.key ? 'bg-primary/10 text-primary border-l-2 border-primary' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50 border-l-2 border-transparent'}`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            )
          })}
        </nav>

        {/* Schedule status */}
        <div className="p-4 border-t border-border">
          <div className="flex items-center gap-2 mb-2">
            <FiClock className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground tracking-wider font-sans uppercase">Schedule</span>
          </div>
          {currentSchedule ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${currentSchedule.is_active ? 'bg-green-500' : 'bg-muted-foreground/40'}`}
                />
                <span className="text-xs text-foreground font-sans tracking-wider">
                  {currentSchedule.is_active ? 'Active' : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground font-sans">
                {cronToHuman(currentSchedule.cron_expression)}
              </p>
              {currentSchedule.next_run_time && (
                <p className="text-xs text-muted-foreground font-sans">
                  Next: {formatTimestamp(currentSchedule.next_run_time)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground font-sans tracking-wider">Daily at 7:00 AM ET</p>
          )}
        </div>

        {/* Agent list compact */}
        <div className="p-4 border-t border-border">
          <p className="text-xs text-muted-foreground tracking-wider font-sans uppercase mb-2">Agents</p>
          <div className="space-y-1.5">
            {AGENTS.map((agent) => (
              <div key={agent.id} className="flex items-center gap-2">
                <span
                  className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${agentActivity.activeAgentId === agent.id ? 'bg-primary animate-pulse' : 'bg-muted-foreground/30'}`}
                />
                <span className="text-xs text-muted-foreground font-sans truncate">{agent.name}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ---- MAIN CONTENT ---- */}
      <main className="flex-1 flex flex-col min-h-screen overflow-hidden">
        {/* Header */}
        <header className="border-b border-border px-8 py-4 flex items-center justify-between bg-card flex-shrink-0">
          <div>
            <h2 className="font-serif text-lg font-medium tracking-wider text-foreground">
              {activeScreen === 'dashboard' && 'Dashboard'}
              {activeScreen === 'history' && 'Report History'}
              {activeScreen === 'settings' && 'Settings'}
            </h2>
            <p className="text-xs text-muted-foreground font-sans tracking-wider mt-0.5">{currentDate}</p>
          </div>
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-2">
              <Label
                htmlFor="sample-toggle"
                className="text-xs text-muted-foreground font-sans tracking-wider cursor-pointer"
              >
                Sample Data
              </Label>
              <Switch id="sample-toggle" checked={showSample} onCheckedChange={setShowSample} />
            </div>
            <DeliveryBadge result={displayResult} />
          </div>
        </header>

        {/* Content */}
        <ScrollArea className="flex-1">
          <div className="p-8">
            {/* ============================================================ */}
            {/* DASHBOARD */}
            {/* ============================================================ */}
            {activeScreen === 'dashboard' && (
              <div>
                {/* Empty state */}
                {displayStocks.length === 0 && !displayResult && (
                  <div className="flex flex-col items-center justify-center py-24">
                    <FiBarChart2 className="w-12 h-12 text-muted-foreground/30 mb-6" />
                    <h3 className="font-serif text-xl font-medium tracking-wider text-foreground mb-2">
                      Welcome to StockPulse
                    </h3>
                    <p className="text-sm text-muted-foreground font-sans tracking-wider mb-6 text-center max-w-md leading-relaxed">
                      Add your portfolio stocks in Settings to begin receiving daily analysis reports with price
                      trends, technical indicators, news, analyst ratings, and more.
                    </p>
                    <Button
                      variant="outline"
                      className="rounded-none tracking-wider font-sans"
                      onClick={() => setActiveScreen('settings')}
                    >
                      <FiSettings className="w-4 h-4 mr-2" />
                      Configure Portfolio
                    </Button>
                  </div>
                )}

                {/* Dashboard with content */}
                {(displayStocks.length > 0 || displayResult) && (
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                    {/* LEFT COLUMN (60%) */}
                    <div className="lg:col-span-3 space-y-6">
                      {/* Run Analysis */}
                      <div className="flex items-center justify-between">
                        <h3 className="font-serif text-base font-medium tracking-wider text-foreground">
                          Today&apos;s Report
                        </h3>
                        <Button
                          className="rounded-none tracking-wider font-sans text-xs"
                          onClick={runAnalysis}
                          disabled={analysisLoading}
                        >
                          {analysisLoading ? (
                            <>
                              <FiRefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                              Analyzing...
                            </>
                          ) : (
                            <>
                              <FiPlay className="w-3.5 h-3.5 mr-2" />
                              Run Analysis Now
                            </>
                          )}
                        </Button>
                      </div>

                      {/* Error message */}
                      {analysisError && (
                        <div className="flex items-start gap-3 p-4 bg-destructive/10 border border-destructive/30">
                          <FiAlertCircle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
                          <p className="text-sm text-destructive font-sans">{analysisError}</p>
                        </div>
                      )}

                      {/* Loading skeleton */}
                      {analysisLoading && (
                        <Card className="border-border bg-card rounded-none">
                          <CardContent className="p-6 space-y-4">
                            <div className="flex items-center gap-3 mb-4">
                              <FiRefreshCw className="w-4 h-4 text-primary animate-spin" />
                              <span className="text-sm font-sans tracking-wider text-primary">
                                Running full analysis pipeline...
                              </span>
                            </div>
                            <Progress value={65} className="h-1 rounded-none" />
                            <div className="space-y-3 mt-4">
                              <Skeleton className="h-4 w-full rounded-none" />
                              <Skeleton className="h-4 w-3/4 rounded-none" />
                              <Skeleton className="h-4 w-5/6 rounded-none" />
                              <Skeleton className="h-4 w-2/3 rounded-none" />
                            </div>
                          </CardContent>
                        </Card>
                      )}

                      {/* Report result */}
                      {displayResult && !analysisLoading && (
                        <Card className="border-border bg-card rounded-none">
                          <CardHeader className="pb-4">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <Badge
                                  variant={displayResult.workflow_status === 'completed' ? 'default' : 'destructive'}
                                  className="rounded-none text-xs font-sans tracking-wider"
                                >
                                  {displayResult.workflow_status ?? 'Unknown'}
                                </Badge>
                                {displayResult.research_complete && (
                                  <Badge
                                    variant="outline"
                                    className="rounded-none text-xs font-sans tracking-wider border-green-500/40 text-green-500"
                                  >
                                    Research Complete
                                  </Badge>
                                )}
                              </div>
                              {displayResult.delivery_timestamp && (
                                <span className="text-xs text-muted-foreground font-mono">
                                  {formatTimestamp(displayResult.delivery_timestamp)}
                                </span>
                              )}
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-6">
                            {/* Summary */}
                            {displayResult.summary && (
                              <div>
                                <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-3">
                                  Summary
                                </h4>
                                {renderMarkdown(displayResult.summary)}
                              </div>
                            )}

                            <Separator className="bg-border" />

                            {/* Stocks analyzed */}
                            {Array.isArray(displayResult.stocks_analyzed) &&
                              displayResult.stocks_analyzed.length > 0 && (
                                <div>
                                  <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-3">
                                    Stocks Analyzed
                                  </h4>
                                  <div className="flex flex-wrap gap-2">
                                    {displayResult.stocks_analyzed.map((ticker) => (
                                      <Badge
                                        key={ticker}
                                        variant="outline"
                                        className="rounded-none font-mono tracking-wider text-xs px-3 py-1"
                                      >
                                        {ticker}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Delivery details */}
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                  Recipient
                                </h4>
                                <p className="text-sm font-sans text-foreground flex items-center gap-2">
                                  <FiMail className="w-3.5 h-3.5 text-muted-foreground" />
                                  {displayResult.recipient_email ?? 'N/A'}
                                </p>
                              </div>
                              <div>
                                <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                  Report Sent
                                </h4>
                                <p className="text-sm font-sans text-foreground flex items-center gap-2">
                                  {displayResult.report_sent ? (
                                    <FiCheckCircle className="w-3.5 h-3.5 text-green-500" />
                                  ) : (
                                    <FiAlertCircle className="w-3.5 h-3.5 text-destructive" />
                                  )}
                                  {displayResult.report_sent ? 'Delivered' : 'Not Sent'}
                                </p>
                              </div>
                            </div>

                            {/* Errors */}
                            {Array.isArray(displayResult.errors) && displayResult.errors.length > 0 && (
                              <div>
                                <h4 className="text-xs text-destructive font-sans tracking-wider uppercase mb-2">
                                  Errors
                                </h4>
                                <div className="space-y-1">
                                  {displayResult.errors.map((err, i) => (
                                    <p key={i} className="text-sm text-destructive font-sans flex items-start gap-2">
                                      <FiAlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                                      {err}
                                    </p>
                                  ))}
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                      {/* No results yet placeholder */}
                      {!displayResult && !analysisLoading && displayStocks.length > 0 && (
                        <Card className="border-border bg-card rounded-none">
                          <CardContent className="p-8 text-center">
                            <FiBarChart2 className="w-8 h-8 text-muted-foreground/30 mx-auto mb-4" />
                            <p className="text-sm text-muted-foreground font-sans tracking-wider leading-relaxed">
                              No analysis has been run yet today. Click &quot;Run Analysis Now&quot; to generate
                              your daily report, or wait for the scheduled run.
                            </p>
                          </CardContent>
                        </Card>
                      )}
                    </div>

                    {/* RIGHT COLUMN (40%) */}
                    <div className="lg:col-span-2 space-y-6">
                      {/* Portfolio Summary */}
                      <Card className="border-border bg-card rounded-none">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-xs font-sans font-medium tracking-wider uppercase text-muted-foreground">
                            Portfolio
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          {displayStocks.length > 0 ? (
                            <div className="space-y-2">
                              {displayStocks.map((ticker) => (
                                <div
                                  key={ticker}
                                  className="flex items-center justify-between p-3 bg-secondary/30 border border-border"
                                >
                                  <div className="flex items-center gap-3">
                                    <FiTrendingUp className="w-4 h-4 text-primary" />
                                    <span className="font-mono text-sm tracking-wider text-foreground">{ticker}</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground font-sans tracking-wider">
                                    Tracked
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground font-sans tracking-wider">
                              No stocks configured
                            </p>
                          )}
                        </CardContent>
                      </Card>

                      {/* Agent Activity Panel */}
                      <ActivityPanel
                        isProcessing={agentActivity.isProcessing}
                        lastThinkingMessage={agentActivity.lastThinkingMessage}
                        activeAgentName={agentActivity.activeAgentName}
                        events={agentActivity.events}
                        isConnected={agentActivity.isConnected}
                      />

                      {/* System Agents */}
                      <Card className="border-border bg-card rounded-none">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-xs font-sans font-medium tracking-wider uppercase text-muted-foreground">
                            System Agents
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-3">
                            {AGENTS.map((agent) => (
                              <div
                                key={agent.id}
                                className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${agentActivity.activeAgentId === agent.id ? 'bg-primary animate-pulse' : 'bg-muted-foreground/30'}`}
                                  />
                                  <span className="text-xs text-foreground font-sans tracking-wider">{agent.name}</span>
                                </div>
                                <Badge
                                  variant="outline"
                                  className="rounded-none text-xs font-sans tracking-wider border-border text-muted-foreground"
                                >
                                  {agent.role}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* REPORT HISTORY */}
            {/* ============================================================ */}
            {activeScreen === 'history' && (
              <div className="space-y-6">
                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by ticker..."
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      className="pl-10 rounded-none font-sans tracking-wider text-sm"
                    />
                  </div>
                  <Select value={historyRange} onValueChange={setHistoryRange}>
                    <SelectTrigger className="w-48 rounded-none font-sans tracking-wider text-sm">
                      <SelectValue placeholder="Date range" />
                    </SelectTrigger>
                    <SelectContent className="rounded-none">
                      <SelectItem value="7" className="font-sans tracking-wider text-sm">
                        Last 7 days
                      </SelectItem>
                      <SelectItem value="30" className="font-sans tracking-wider text-sm">
                        Last 30 days
                      </SelectItem>
                      <SelectItem value="90" className="font-sans tracking-wider text-sm">
                        Last 90 days
                      </SelectItem>
                      <SelectItem value="all" className="font-sans tracking-wider text-sm">
                        All time
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Report list */}
                {filteredHistory.length === 0 ? (
                  <div className="text-center py-16">
                    <FiCalendar className="w-10 h-10 text-muted-foreground/30 mx-auto mb-4" />
                    <p className="text-sm text-muted-foreground font-sans tracking-wider">
                      {displayHistory.length === 0
                        ? 'No reports yet. Run your first analysis from the Dashboard.'
                        : 'No reports match your filters.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredHistory.map((entry) => (
                      <Collapsible
                        key={entry.id}
                        open={expandedReport === entry.id}
                        onOpenChange={(open) => setExpandedReport(open ? entry.id : null)}
                      >
                        <Card className="border-border bg-card rounded-none">
                          <CollapsibleTrigger asChild>
                            <button className="w-full text-left">
                              <CardHeader className="pb-2">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-3">
                                    <Badge
                                      variant={entry.status === 'delivered' ? 'default' : 'destructive'}
                                      className="rounded-none text-xs font-sans tracking-wider"
                                    >
                                      {entry.status === 'delivered' ? 'Delivered' : 'Failed'}
                                    </Badge>
                                    <span className="text-xs text-muted-foreground font-mono">
                                      {formatTimestamp(entry.date)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground font-sans tracking-wider">
                                      {Array.isArray(entry.stocks) ? entry.stocks.length : 0} stocks
                                    </span>
                                    {expandedReport === entry.id ? (
                                      <FiChevronUp className="w-4 h-4 text-muted-foreground" />
                                    ) : (
                                      <FiChevronDown className="w-4 h-4 text-muted-foreground" />
                                    )}
                                  </div>
                                </div>
                              </CardHeader>
                              <CardContent className="pt-0 pb-3">
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                  {Array.isArray(entry.stocks) &&
                                    entry.stocks.map((t) => (
                                      <span key={t} className="text-xs font-mono text-primary tracking-wider">
                                        {t}
                                      </span>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground font-sans leading-relaxed line-clamp-2">
                                  {entry.summary}
                                </p>
                              </CardContent>
                            </button>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <div className="px-6 pb-6 border-t border-border pt-4">
                              <div className="space-y-4">
                                {entry.fullResult?.summary && (
                                  <div>
                                    <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-2">
                                      Full Summary
                                    </h4>
                                    {renderMarkdown(entry.fullResult.summary)}
                                  </div>
                                )}
                                <div className="grid grid-cols-2 gap-4 mt-4">
                                  <div>
                                    <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                      Status
                                    </h4>
                                    <p className="text-sm font-sans text-foreground">
                                      {entry.fullResult?.workflow_status ?? 'N/A'}
                                    </p>
                                  </div>
                                  <div>
                                    <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                      Recipient
                                    </h4>
                                    <p className="text-sm font-sans text-foreground flex items-center gap-1">
                                      <FiMail className="w-3 h-3 text-muted-foreground" />
                                      {entry.email}
                                    </p>
                                  </div>
                                  <div>
                                    <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                      Research
                                    </h4>
                                    <p className="text-sm font-sans text-foreground flex items-center gap-1">
                                      {entry.fullResult?.research_complete ? (
                                        <FiCheckCircle className="w-3 h-3 text-green-500" />
                                      ) : (
                                        <FiAlertCircle className="w-3 h-3 text-destructive" />
                                      )}
                                      {entry.fullResult?.research_complete ? 'Complete' : 'Incomplete'}
                                    </p>
                                  </div>
                                  <div>
                                    <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase mb-1">
                                      Delivered
                                    </h4>
                                    <p className="text-sm font-mono text-foreground">
                                      {formatTimestamp(entry.fullResult?.delivery_timestamp)}
                                    </p>
                                  </div>
                                </div>
                                {Array.isArray(entry.fullResult?.errors) &&
                                  entry.fullResult.errors.length > 0 && (
                                    <div className="mt-3">
                                      <h4 className="text-xs text-destructive font-sans tracking-wider uppercase mb-2">
                                        Errors
                                      </h4>
                                      {entry.fullResult.errors.map((err, i) => (
                                        <p key={i} className="text-sm text-destructive font-sans">
                                          {err}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                              </div>
                            </div>
                          </CollapsibleContent>
                        </Card>
                      </Collapsible>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* SETTINGS */}
            {/* ============================================================ */}
            {activeScreen === 'settings' && (
              <div className="max-w-3xl space-y-8">
                {/* Portfolio Configuration */}
                <Card className="border-border bg-card rounded-none">
                  <CardHeader>
                    <CardTitle className="font-serif text-base font-medium tracking-wider">
                      Portfolio Configuration
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground font-sans tracking-wider">
                      Add the stock tickers you want to track daily.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input
                        placeholder="Enter ticker (e.g., AAPL)"
                        value={tickerInput}
                        onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addTicker()
                        }}
                        className="rounded-none font-mono tracking-wider text-sm flex-1"
                      />
                      <Button
                        variant="outline"
                        className="rounded-none tracking-wider font-sans text-sm"
                        onClick={addTicker}
                        disabled={!tickerInput.trim()}
                      >
                        <FiPlus className="w-4 h-4 mr-1" />
                        Add
                      </Button>
                    </div>
                    {stocks.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {stocks.map((ticker) => (
                          <TickerChip key={ticker} ticker={ticker} onRemove={() => removeTicker(ticker)} />
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground font-sans tracking-wider">No tickers added yet.</p>
                    )}
                  </CardContent>
                </Card>

                {/* Email Settings */}
                <Card className="border-border bg-card rounded-none">
                  <CardHeader>
                    <CardTitle className="font-serif text-base font-medium tracking-wider">Email Delivery</CardTitle>
                    <CardDescription className="text-xs text-muted-foreground font-sans tracking-wider">
                      Configure where and when your daily report is delivered.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                        Recipient Email
                      </Label>
                      <Input
                        type="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="rounded-none font-sans tracking-wider text-sm mt-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">Hour</Label>
                        <Select value={deliveryHour} onValueChange={setDeliveryHour}>
                          <SelectTrigger className="rounded-none font-mono text-sm mt-1.5">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-none max-h-60">
                            {Array.from({ length: 24 }, (_, i) => (
                              <SelectItem key={i} value={String(i)} className="font-mono text-sm">
                                {i.toString().padStart(2, '0')}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                          Minute
                        </Label>
                        <Select value={deliveryMinute} onValueChange={setDeliveryMinute}>
                          <SelectTrigger className="rounded-none font-mono text-sm mt-1.5">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-none">
                            {['00', '15', '30', '45'].map((m) => (
                              <SelectItem key={m} value={m} className="font-mono text-sm">
                                {m}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                          Timezone
                        </Label>
                        <Select value={timezone} onValueChange={setTimezone}>
                          <SelectTrigger className="rounded-none font-sans text-sm mt-1.5">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-none">
                            <SelectItem value="America/New_York" className="font-sans text-sm">
                              Eastern (ET)
                            </SelectItem>
                            <SelectItem value="America/Chicago" className="font-sans text-sm">
                              Central (CT)
                            </SelectItem>
                            <SelectItem value="America/Denver" className="font-sans text-sm">
                              Mountain (MT)
                            </SelectItem>
                            <SelectItem value="America/Los_Angeles" className="font-sans text-sm">
                              Pacific (PT)
                            </SelectItem>
                            <SelectItem value="UTC" className="font-sans text-sm">
                              UTC
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Schedule Management */}
                <Card className="border-border bg-card rounded-none">
                  <CardHeader>
                    <CardTitle className="font-serif text-base font-medium tracking-wider">
                      Schedule Management
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground font-sans tracking-wider">
                      Manage the automated daily analysis schedule.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {currentSchedule ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                              Status
                            </Label>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${currentSchedule.is_active ? 'bg-green-500' : 'bg-muted-foreground/40'}`}
                              />
                              <span className="text-sm font-sans text-foreground tracking-wider">
                                {currentSchedule.is_active ? 'Active' : 'Paused'}
                              </span>
                            </div>
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                              Schedule
                            </Label>
                            <p className="text-sm font-sans text-foreground tracking-wider mt-1.5">
                              {cronToHuman(currentSchedule.cron_expression)}
                            </p>
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                              Next Run
                            </Label>
                            <p className="text-sm font-mono text-foreground mt-1.5">
                              {currentSchedule.next_run_time
                                ? formatTimestamp(currentSchedule.next_run_time)
                                : 'N/A'}
                            </p>
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                              Last Run
                            </Label>
                            <p className="text-sm font-mono text-foreground mt-1.5">
                              {currentSchedule.last_run_at
                                ? formatTimestamp(currentSchedule.last_run_at)
                                : 'Never'}
                            </p>
                          </div>
                        </div>

                        <Separator className="bg-border" />

                        <div className="flex gap-3">
                          {currentSchedule.is_active ? (
                            <Button
                              variant="outline"
                              className="rounded-none tracking-wider font-sans text-sm"
                              onClick={() => handleToggleSchedule(currentSchedule)}
                              disabled={scheduler.loading}
                            >
                              {scheduler.loading ? (
                                <FiRefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                              ) : (
                                <FiPause className="w-3.5 h-3.5 mr-2" />
                              )}
                              Pause Schedule
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              className="rounded-none tracking-wider font-sans text-sm"
                              onClick={() => handleToggleSchedule(currentSchedule)}
                              disabled={scheduler.loading}
                            >
                              {scheduler.loading ? (
                                <FiRefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                              ) : (
                                <FiPlay className="w-3.5 h-3.5 mr-2" />
                              )}
                              Resume Schedule
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            className="rounded-none tracking-wider font-sans text-sm"
                            onClick={handleTriggerNow}
                            disabled={scheduler.loading}
                          >
                            <FiRefreshCw className="w-3.5 h-3.5 mr-2" />
                            Trigger Now
                          </Button>
                        </div>

                        {scheduleStatus && (
                          <p
                            className={`text-sm font-sans tracking-wider ${scheduleStatus.type === 'success' ? 'text-green-500' : 'text-destructive'}`}
                          >
                            {scheduleStatus.text}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="text-center py-6">
                        {scheduler.loading ? (
                          <div className="space-y-2">
                            <Skeleton className="h-4 w-48 mx-auto rounded-none" />
                            <Skeleton className="h-4 w-32 mx-auto rounded-none" />
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground font-sans tracking-wider">
                            Schedule not found. It may not have been created yet.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Execution Logs */}
                    <Separator className="bg-border" />
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-xs text-muted-foreground font-sans tracking-wider uppercase">
                          Recent Executions
                        </h4>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-none text-xs tracking-wider font-sans h-7 w-7 p-0"
                          onClick={loadScheduleLogs}
                          disabled={scheduleLogsLoading}
                        >
                          <FiRefreshCw className={`w-3 h-3 ${scheduleLogsLoading ? 'animate-spin' : ''}`} />
                        </Button>
                      </div>

                      {scheduleLogsLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-10 w-full rounded-none" />
                          <Skeleton className="h-10 w-full rounded-none" />
                          <Skeleton className="h-10 w-full rounded-none" />
                        </div>
                      ) : scheduleLogs.length > 0 ? (
                        <div className="space-y-2">
                          {scheduleLogs.map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between p-3 bg-secondary/30 border border-border"
                            >
                              <div className="flex items-center gap-3">
                                {log.success ? (
                                  <FiCheckCircle className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />
                                ) : (
                                  <FiAlertCircle className="w-3.5 h-3.5 text-destructive flex-shrink-0" />
                                )}
                                <div>
                                  <p className="text-xs font-mono text-foreground">
                                    {formatTimestamp(log.executed_at)}
                                  </p>
                                  {log.error_message && (
                                    <p className="text-xs text-destructive mt-0.5 font-sans">{log.error_message}</p>
                                  )}
                                </div>
                              </div>
                              <Badge
                                variant={log.success ? 'default' : 'destructive'}
                                className="rounded-none text-xs font-sans tracking-wider"
                              >
                                {log.success ? 'Success' : 'Failed'}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground font-sans tracking-wider text-center py-4">
                          No execution logs available.
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Save Button */}
                <div className="flex items-center gap-4">
                  <Button className="rounded-none tracking-wider font-sans" onClick={handleSaveSettings}>
                    Save Settings
                  </Button>
                  {settingsMessage && (
                    <p
                      className={`text-sm font-sans tracking-wider ${settingsMessage.type === 'success' ? 'text-green-500' : 'text-destructive'}`}
                    >
                      {settingsMessage.text}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </main>
    </div>
  )
}
