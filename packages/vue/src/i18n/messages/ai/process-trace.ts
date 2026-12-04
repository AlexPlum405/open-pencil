import { params } from '@nanostores/i18n'

export const aiProcessTraceDefaults = {
  processCollapse: 'Process detail folding',
  processCollapseHint:
    'Controls how much of each reply’s reasoning, image analysis, and tool trace stays expanded.',
  processCollapseCompact: 'Compact (fold whole turn)',
  processCollapseBalanced: 'Balanced (fold older steps)',
  processCollapseVerbose: 'Verbose (expand all details)',
  chatWorking: 'Working…',
  chatWorkingElapsed: params('Working ({seconds}s)…'),
  chatWaitingModel: params('Waiting for {model} ({seconds}s)…'),
  chatThinkingPhase: params('Thinking ({seconds}s)…'),
  chatRunningTool: params('Running {tool} ({seconds}s)…'),
  chatWritingReply: params('Writing response ({seconds}s)…'),
  thinkingElapsed: params('Thinking · {seconds}s'),
  processSummaryTitle: 'Execution trace',
  processSummaryThoughts: params('{count} thoughts'),
  processSummaryTools: params('{count} tools'),
  processSummarySubagents: params('{count} subagents'),
  imageAnalysisHeading: 'Reference image analysis',
  imageAnalysisSummary: params('Analyzed by {model} · {seconds}s'),
  openAppLogs: 'View app logs…'
} as const
