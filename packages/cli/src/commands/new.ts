import { resolve } from 'node:path'

import { defineCommand } from 'citty'

import { renderJSX } from '@open-pencil/core/design-jsx'
import { getStarterTemplate, listStarterTemplates } from '@open-pencil/core/tools'
import { SceneGraph } from '@open-pencil/scene-graph'

import { bold, dim, ok, printError } from '#cli/format'
import { writeFigDocument } from '#cli/headless'

export default defineCommand({
  meta: { description: 'Create a new .fig document from a built-in starter template' },
  args: {
    output: {
      type: 'positional',
      description: 'Output .fig file path (default: <template-id>.fig)',
      required: false
    },
    template: {
      type: 'string',
      alias: 't',
      description: 'Starter template ID (run with --list-templates to see options)',
      required: false
    },
    'list-templates': {
      type: 'boolean',
      description: 'List available built-in starter templates',
      default: false
    }
  },
  async run({ args }) {
    const templates = listStarterTemplates()
    if (args['list-templates'] || !args.template) {
      for (const item of templates) {
        console.log(
          bold(item.id.padEnd(23)),
          item.name.padEnd(24),
          dim(`${item.width}×${item.height}`),
          item.description
        )
      }
      if (!args['list-templates'] && !args.template) {
        console.log('')
        console.log(dim('Usage: openpencil new --template <id> [output.fig]'))
      }
      return
    }

    const template = getStarterTemplate(args.template)
    if (!template) {
      printError(
        `Unknown template "${args.template}". Available: ${templates.map((item) => item.id).join(', ')}.`
      )
      process.exit(1)
    }

    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    await renderJSX(graph, template.jsx, { parentId: page.id })

    const outputPath = resolve(args.output || `${template.id}.fig`)
    await writeFigDocument(graph, outputPath)
    console.log(ok(`Created ${template.name} → ${outputPath}`))
  }
})
