import type { StarterTemplate } from './types'

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: 'saas-dashboard',
    name: 'SaaS Dashboard',
    category: 'dashboard',
    width: 1440,
    height: 900,
    description: 'Desktop SaaS analytics workspace with sidebar navigation, KPI summary cards, and activity table.',
    jsx: `<Frame name="SaaS Dashboard" w={1440} h={900} flex="row" bg="#F8FAFC">
  <Frame name="Sidebar" w={248} h="fill" flex="col" gap={24} p={24} bg="#0F172A">
    <Frame name="Brand" flex="row" gap={10} items="center">
      <Frame name="Logo Mark" w={28} h={28} rounded={8} bg="#3B82F6" />
      <Text size={16} weight="bold" color="#FFFFFF">Acme Analytics</Text>
    </Frame>
    <Frame name="Navigation" w="fill" flex="col" gap={6}>
      <Frame name="Nav Overview" w="fill" p={10} rounded={8} bg="#1E293B">
        <Text size={13} weight="semibold" color="#FFFFFF">Overview</Text>
      </Frame>
      <Frame name="Nav Revenue" w="fill" p={10} rounded={8}>
        <Text size={13} weight="medium" color="#94A3B8">Revenue</Text>
      </Frame>
      <Frame name="Nav Customers" w="fill" p={10} rounded={8}>
        <Text size={13} weight="medium" color="#94A3B8">Customers</Text>
      </Frame>
      <Frame name="Nav Billing" w="fill" p={10} rounded={8}>
        <Text size={13} weight="medium" color="#94A3B8">Billing</Text>
      </Frame>
      <Frame name="Nav Settings" w="fill" p={10} rounded={8}>
        <Text size={13} weight="medium" color="#94A3B8">Settings</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Main Workspace" w="fill" h="fill" flex="col" gap={24} p={32}>
    <Frame name="Top Bar" w="fill" flex="row" justify="between" items="center">
      <Frame name="Heading" flex="col" gap={4}>
        <Text size={24} weight="bold" color="#0F172A">Executive Overview</Text>
        <Text size={13} color="#64748B">Live product metrics across active workspaces</Text>
      </Frame>
      <Frame name="Primary Action" px={16} py={10} rounded={8} bg="#2563EB">
        <Text size={13} weight="semibold" color="#FFFFFF">Export Report</Text>
      </Frame>
    </Frame>
    <Frame name="KPI Row" w="fill" flex="row" gap={16}>
      <Frame name="KPI MRR" w="fill" flex="col" gap={8} p={20} rounded={12} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Text size={12} weight="medium" color="#64748B">Monthly Recurring Revenue</Text>
        <Text size={28} weight="bold" color="#0F172A">$148,200</Text>
        <Text size={12} weight="medium" color="#16A34A">+14.2% vs last month</Text>
      </Frame>
      <Frame name="KPI Active Users" w="fill" flex="col" gap={8} p={20} rounded={12} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Text size={12} weight="medium" color="#64748B">Active Teams</Text>
        <Text size={28} weight="bold" color="#0F172A">2,840</Text>
        <Text size={12} weight="medium" color="#16A34A">+8.6% vs last month</Text>
      </Frame>
      <Frame name="KPI Retention" w="fill" flex="col" gap={8} p={20} rounded={12} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Text size={12} weight="medium" color="#64748B">Net Retention</Text>
        <Text size={28} weight="bold" color="#0F172A">118%</Text>
        <Text size={12} weight="medium" color="#2563EB">Top quartile cohort</Text>
      </Frame>
    </Frame>
    <Frame name="Recent Accounts" w="fill" h="fill" flex="col" gap={16} p={24} rounded={12} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
      <Text size={16} weight="semibold" color="#0F172A">Recent Enterprise Upgrades</Text>
      <Frame name="Table Header" w="fill" flex="row" justify="between" py={10} px={12} rounded={6} bg="#F1F5F9">
        <Text size={12} weight="semibold" color="#475569">Workspace</Text>
        <Text size={12} weight="semibold" color="#475569">Plan</Text>
        <Text size={12} weight="semibold" color="#475569">Seats</Text>
        <Text size={12} weight="semibold" color="#475569">ARR</Text>
      </Frame>
      <Frame name="Row 1" w="fill" flex="row" justify="between" py={12} px={12} stroke="#F1F5F9" strokeWidth={1}>
        <Text size={13} weight="medium" color="#0F172A">Northstar Labs</Text>
        <Text size={13} color="#475569">Enterprise</Text>
        <Text size={13} color="#475569">120</Text>
        <Text size={13} weight="semibold" color="#0F172A">$48,000</Text>
      </Frame>
      <Frame name="Row 2" w="fill" flex="row" justify="between" py={12} px={12} stroke="#F1F5F9" strokeWidth={1}>
        <Text size={13} weight="medium" color="#0F172A">Kestrel Studio</Text>
        <Text size={13} color="#475569">Scale</Text>
        <Text size={13} color="#475569">64</Text>
        <Text size={13} weight="semibold" color="#0F172A">$24,960</Text>
      </Frame>
      <Frame name="Row 3" w="fill" flex="row" justify="between" py={12} px={12} stroke="#F1F5F9" strokeWidth={1}>
        <Text size={13} weight="medium" color="#0F172A">Helios Robotics</Text>
        <Text size={13} color="#475569">Enterprise</Text>
        <Text size={13} color="#475569">95</Text>
        <Text size={13} weight="semibold" color="#0F172A">$38,000</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>`
  },
  {
    id: 'mobile-app-shell',
    name: 'Mobile App Shell',
    category: 'mobile',
    width: 390,
    height: 844,
    description: 'iOS-sized mobile app shell with header, hero summary card, quick actions, feed items, and bottom tab bar.',
    jsx: `<Frame name="Mobile App Shell" w={390} h={844} flex="col" justify="between" bg="#F8FAFC" rounded={32} stroke="#CBD5E1" strokeWidth={1}>
  <Frame name="Body" w="fill" flex="col" gap={20} p={20}>
    <Frame name="Header" w="fill" flex="row" justify="between" items="center" pt={16}>
      <Frame name="Greeting" flex="col" gap={2}>
        <Text size={12} color="#64748B">Good morning</Text>
        <Text size={22} weight="bold" color="#0F172A">Alex Chen</Text>
      </Frame>
      <Frame name="Avatar" w={40} h={40} rounded={20} bg="#2563EB" flex="row" justify="center" items="center">
        <Text size={14} weight="bold" color="#FFFFFF">AC</Text>
      </Frame>
    </Frame>
    <Frame name="Hero Card" w="fill" flex="col" gap={12} p={20} rounded={20} bg="#0F172A">
      <Text size={12} weight="medium" color="#94A3B8">Total Balance</Text>
      <Text size={32} weight="bold" color="#FFFFFF">$18,420.50</Text>
      <Frame name="Quick Actions" w="fill" flex="row" gap={10} pt={6}>
        <Frame name="Action Send" w="fill" py={10} rounded={10} bg="#2563EB" flex="row" justify="center">
          <Text size={13} weight="semibold" color="#FFFFFF">Send</Text>
        </Frame>
        <Frame name="Action Receive" w="fill" py={10} rounded={10} bg="#1E293B" flex="row" justify="center">
          <Text size={13} weight="semibold" color="#FFFFFF">Request</Text>
        </Frame>
      </Frame>
    </Frame>
    <Frame name="Activity Section" w="fill" flex="col" gap={12}>
      <Text size={15} weight="semibold" color="#0F172A">Recent Activity</Text>
      <Frame name="Item 1" w="fill" flex="row" justify="between" items="center" p={14} rounded={14} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Frame flex="col" gap={2}>
          <Text size={14} weight="semibold" color="#0F172A">Design Cloud Pro</Text>
          <Text size={12} color="#64748B">Today · Subscription</Text>
        </Frame>
        <Text size={14} weight="semibold" color="#0F172A">-$24.00</Text>
      </Frame>
      <Frame name="Item 2" w="fill" flex="row" justify="between" items="center" p={14} rounded={14} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Frame flex="col" gap={2}>
          <Text size={14} weight="semibold" color="#0F172A">Client Retainer</Text>
          <Text size={12} color="#64748B">Yesterday · Incoming</Text>
        </Frame>
        <Text size={14} weight="semibold" color="#16A34A">+$3,200.00</Text>
      </Frame>
      <Frame name="Item 3" w="fill" flex="row" justify="between" items="center" p={14} rounded={14} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
        <Frame flex="col" gap={2}>
          <Text size={14} weight="semibold" color="#0F172A">Coffee Roasters</Text>
          <Text size={12} color="#64748B">May 12 · Food</Text>
        </Frame>
        <Text size={14} weight="semibold" color="#0F172A">-$6.80</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Tab Bar" w="fill" flex="row" justify="around" items="center" py={16} px={12} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
    <Text size={12} weight="semibold" color="#2563EB">Home</Text>
    <Text size={12} weight="medium" color="#64748B">Cards</Text>
    <Text size={12} weight="medium" color="#64748B">Insights</Text>
    <Text size={12} weight="medium" color="#64748B">Profile</Text>
  </Frame>
</Frame>`
  },
  {
    id: 'marketing-landing',
    name: 'Marketing Landing Page',
    category: 'marketing',
    width: 1440,
    height: 1200,
    description: 'High-conversion product landing page with navigation bar, centered hero section, 3-column feature bento grid, and pricing CTA.',
    jsx: `<Frame name="Marketing Landing" w={1440} h={1200} flex="col" gap={48} p={48} bg="#FFFFFF">
  <Frame name="Navbar" w="fill" flex="row" justify="between" items="center">
    <Text size={20} weight="bold" color="#0F172A">OpenPencil Studio</Text>
    <Frame name="Nav Links" flex="row" gap={28} items="center">
      <Text size={14} color="#475569">Product</Text>
      <Text size={14} color="#475569">Templates</Text>
      <Text size={14} color="#475569">Pricing</Text>
      <Frame name="CTA Button" px={18} py={10} rounded={999} bg="#0F172A">
        <Text size={13} weight="semibold" color="#FFFFFF">Start Designing</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Hero" w="fill" flex="col" items="center" gap={20} py={48} px={64} rounded={24} bg="#F8FAFC">
    <Frame name="Badge" px={14} py={6} rounded={999} bg="#DBEAFE">
      <Text size={12} weight="semibold" color="#1D4ED8">AI-Native Vector Design</Text>
    </Frame>
    <Text size={52} weight="bold" color="#0F172A">Design systems that ship at code speed</Text>
    <Text size={18} color="#475569">Go from prompt and DESIGN.md tokens to production-ready vector layouts in minutes.</Text>
    <Frame name="Hero Actions" flex="row" gap={14} pt={8}>
      <Frame name="Primary CTA" px={24} py={14} rounded={10} bg="#2563EB">
        <Text size={15} weight="semibold" color="#FFFFFF">Try Free Workspace</Text>
      </Frame>
      <Frame name="Secondary CTA" px={24} py={14} rounded={10} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={1}>
        <Text size={15} weight="semibold" color="#0F172A">Explore Templates</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Feature Grid" w="fill" flex="row" gap={24}>
    <Frame name="Feature 1" w="fill" flex="col" gap={12} p={28} rounded={16} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
      <Text size={18} weight="bold" color="#0F172A">Token-First Architecture</Text>
      <Text size={14} color="#475569">Sync color, spacing, and typography scales directly between DESIGN.md and native Variables.</Text>
    </Frame>
    <Frame name="Feature 2" w="fill" flex="col" gap={12} p={28} rounded={16} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
      <Text size={18} weight="bold" color="#0F172A">Multi-Agent Parallel Canvas</Text>
      <Text size={14} color="#475569">Split large screens across isolated subtree workers with zero conflict and live cursors.</Text>
    </Frame>
    <Frame name="Feature 3" w="fill" flex="col" gap={12} p={28} rounded={16} bg="#FFFFFF" stroke="#E2E8F0" strokeWidth={1}>
      <Text size={18} weight="bold" color="#0F172A">Automated Visual Review</Text>
      <Text size={14} color="#475569">Audit contrast, alignment, and hierarchy across 12 dimensions with bounded auto-fix loops.</Text>
    </Frame>
  </Frame>
  <Frame name="Footer Banner" w="fill" flex="row" justify="between" items="center" p={32} rounded={20} bg="#0F172A">
    <Frame flex="col" gap={6}>
      <Text size={24} weight="bold" color="#FFFFFF">Ready to upgrade your design workflow?</Text>
      <Text size={14} color="#94A3B8">Open-source, local-first, and MCP-ready out of the box.</Text>
    </Frame>
    <Frame px={22} py={12} rounded={10} bg="#3B82F6">
      <Text size={14} weight="semibold" color="#FFFFFF">Download Desktop App</Text>
    </Frame>
  </Frame>
</Frame>`
  },
  {
    id: 'design-system-starter',
    name: 'Design System Starter',
    category: 'design-system',
    width: 1280,
    height: 960,
    description: 'Foundational design system specification sheet featuring color palette swatches, typography scale, and core button/card primitives.',
    jsx: `<Frame name="Design System Starter" w={1280} h={960} flex="col" gap={36} p={48} bg="#FFFFFF">
  <Frame name="Title Block" w="fill" flex="col" gap={6}>
    <Text size={32} weight="bold" color="#0F172A">Design System Foundation</Text>
    <Text size={14} color="#64748B">Core color tokens, typographic hierarchy, and interactive component primitives.</Text>
  </Frame>
  <Frame name="Color Swatches" w="fill" flex="col" gap={14}>
    <Text size={16} weight="semibold" color="#0F172A">Color Palette</Text>
    <Frame name="Swatch Row" w="fill" flex="row" gap={16}>
      <Frame name="Primary Swatch" w="fill" flex="col" gap={8} p={12} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
        <Frame w="fill" h={64} rounded={8} bg="#2563EB" />
        <Text size={13} weight="semibold" color="#0F172A">Primary / 600</Text>
        <Text size={12} color="#64748B">#2563EB</Text>
      </Frame>
      <Frame name="Ink Swatch" w="fill" flex="col" gap={8} p={12} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
        <Frame w="fill" h={64} rounded={8} bg="#0F172A" />
        <Text size={13} weight="semibold" color="#0F172A">Neutral / 900</Text>
        <Text size={12} color="#64748B">#0F172A</Text>
      </Frame>
      <Frame name="Success Swatch" w="fill" flex="col" gap={8} p={12} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
        <Frame w="fill" h={64} rounded={8} bg="#16A34A" />
        <Text size={13} weight="semibold" color="#0F172A">Success / 600</Text>
        <Text size={12} color="#64748B">#16A34A</Text>
      </Frame>
      <Frame name="Warning Swatch" w="fill" flex="col" gap={8} p={12} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
        <Frame w="fill" h={64} rounded={8} bg="#D97706" />
        <Text size={13} weight="semibold" color="#0F172A">Warning / 600</Text>
        <Text size={12} color="#64748B">#D97706</Text>
      </Frame>
      <Frame name="Danger Swatch" w="fill" flex="col" gap={8} p={12} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
        <Frame w="fill" h={64} rounded={8} bg="#DC2626" />
        <Text size={13} weight="semibold" color="#0F172A">Danger / 600</Text>
        <Text size={12} color="#64748B">#DC2626</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Typography Scale" w="fill" flex="col" gap={12}>
    <Text size={16} weight="semibold" color="#0F172A">Typography Scale</Text>
    <Frame w="fill" flex="col" gap={10} p={24} rounded={12} bg="#F8FAFC" stroke="#E2E8F0" strokeWidth={1}>
      <Text size={36} weight="bold" color="#0F172A">Display Heading — 36px Bold</Text>
      <Text size={24} weight="semibold" color="#0F172A">Section Title — 24px Semibold</Text>
      <Text size={16} weight="medium" color="#334155">Body Large — 16px Medium</Text>
      <Text size={14} color="#475569">Body Default — 14px Regular for dense product interfaces and forms.</Text>
      <Text size={12} color="#64748B">Caption & Metadata — 12px Regular</Text>
    </Frame>
  </Frame>
  <Frame name="Component Primitives" w="fill" flex="col" gap={14}>
    <Text size={16} weight="semibold" color="#0F172A">Interactive Primitives</Text>
    <Frame name="Buttons Row" flex="row" gap={14} items="center">
      <Frame name="Button Primary" px={20} py={10} rounded={8} bg="#2563EB">
        <Text size={14} weight="semibold" color="#FFFFFF">Primary Action</Text>
      </Frame>
      <Frame name="Button Secondary" px={20} py={10} rounded={8} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={1}>
        <Text size={14} weight="semibold" color="#0F172A">Secondary</Text>
      </Frame>
      <Frame name="Button Subtle" px={20} py={10} rounded={8} bg="#F1F5F9">
        <Text size={14} weight="medium" color="#334155">Subtle</Text>
      </Frame>
      <Frame name="Badge Status" px={12} py={6} rounded={999} bg="#DCFCE7">
        <Text size={12} weight="semibold" color="#15803D">Active</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>`
  },
  {
    id: 'wireframe-kit',
    name: 'Wireframe Kit',
    category: 'wireframe',
    width: 1200,
    height: 840,
    description: 'Low-fidelity grayscale wireframe board for rapid information architecture and layout exploration.',
    jsx: `<Frame name="Wireframe Kit" w={1200} h={840} flex="col" gap={28} p={40} bg="#F4F4F5">
  <Frame name="Wireframe Header" w="fill" flex="row" justify="between" items="center" p={20} rounded={8} bg="#FFFFFF" stroke="#A1A1AA" strokeWidth={1}>
    <Frame name="Logo Placeholder" w={120} h={24} rounded={4} bg="#D4D4D8" />
    <Frame name="Nav Placeholders" flex="row" gap={16}>
      <Frame w={64} h={16} rounded={4} bg="#E4E4E7" />
      <Frame w={64} h={16} rounded={4} bg="#E4E4E7" />
      <Frame w={64} h={16} rounded={4} bg="#E4E4E7" />
      <Frame w={88} h={28} rounded={6} bg="#71717A" />
    </Frame>
  </Frame>
  <Frame name="Wireframe Main" w="fill" h="fill" flex="row" gap={24}>
    <Frame name="Left Column" w={320} h="fill" flex="col" gap={16} p={20} rounded={8} bg="#FFFFFF" stroke="#A1A1AA" strokeWidth={1}>
      <Text size={14} weight="semibold" color="#3F3F46">Filter / Outline Panel</Text>
      <Frame w="fill" h={36} rounded={6} bg="#F4F4F5" stroke="#D4D4D8" strokeWidth={1} />
      <Frame w="fill" h={24} rounded={4} bg="#E4E4E7" />
      <Frame w="fill" h={24} rounded={4} bg="#E4E4E7" />
      <Frame w="fill" h={24} rounded={4} bg="#E4E4E7" />
      <Frame w="fill" h={120} rounded={6} bg="#F4F4F5" stroke="#D4D4D8" strokeWidth={1} />
    </Frame>
    <Frame name="Content Area" w="fill" h="fill" flex="col" gap={20} p={24} rounded={8} bg="#FFFFFF" stroke="#A1A1AA" strokeWidth={1}>
      <Text size={16} weight="semibold" color="#27272A">Primary Content Canvas</Text>
      <Frame name="Media Placeholder" w="fill" h={220} rounded={8} bg="#E4E4E7" flex="row" justify="center" items="center">
        <Text size={14} color="#52525B">Hero Media / Chart Area</Text>
      </Frame>
      <Frame name="Card Grid" w="fill" flex="row" gap={16}>
        <Frame name="Block A" w="fill" h={180} flex="col" gap={10} p={16} rounded={8} bg="#F4F4F5" stroke="#D4D4D8" strokeWidth={1}>
          <Frame w={120} h={16} rounded={4} bg="#A1A1AA" />
          <Frame w="fill" h={12} rounded={4} bg="#D4D4D8" />
          <Frame w="fill" h={12} rounded={4} bg="#D4D4D8" />
        </Frame>
        <Frame name="Block B" w="fill" h={180} flex="col" gap={10} p={16} rounded={8} bg="#F4F4F5" stroke="#D4D4D8" strokeWidth={1}>
          <Frame w={120} h={16} rounded={4} bg="#A1A1AA" />
          <Frame w="fill" h={12} rounded={4} bg="#D4D4D8" />
          <Frame w="fill" h={12} rounded={4} bg="#D4D4D8" />
        </Frame>
      </Frame>
    </Frame>
  </Frame>
</Frame>`
  },
  {
    id: 'slide-deck-starter',
    name: 'Slide Deck Starter',
    category: 'slides',
    width: 1280,
    height: 720,
    description: 'Widescreen 16:9 presentation master slide with dark editorial styling, KPI highlight block, and clean footer.',
    jsx: `<Frame name="Slide 01 — Cover" w={1280} h={720} flex="col" justify="between" p={64} bg="#0B1120">
  <Frame name="Slide Top" w="fill" flex="row" justify="between" items="center">
    <Frame px={14} py={6} rounded={999} bg="#1E293B">
      <Text size={12} weight="semibold" color="#60A5FA">Q4 PRODUCT STRATEGY</Text>
    </Frame>
    <Text size={13} color="#64748B">01 / 12</Text>
  </Frame>
  <Frame name="Slide Center" w="fill" flex="row" justify="between" items="center" gap={48}>
    <Frame name="Headline" w="fill" flex="col" gap={18}>
      <Text size={54} weight="bold" color="#FFFFFF">Building AI-Native Design Systems</Text>
      <Text size={20} color="#94A3B8">Unifying design tokens, multi-agent layout workflows, and automated visual QA.</Text>
    </Frame>
    <Frame name="Metric Callout" w={340} flex="col" gap={16} p={28} rounded={20} bg="#111C33" stroke="#1E293B" strokeWidth={1}>
      <Text size={13} weight="medium" color="#94A3B8">Delivery Velocity</Text>
      <Text size={48} weight="bold" color="#38BDF8">3.4×</Text>
      <Text size={14} color="#CBD5E1">Faster iteration from spec to verified high-fidelity frames.</Text>
    </Frame>
  </Frame>
  <Frame name="Slide Footer" w="fill" flex="row" justify="between" items="center">
    <Text size={13} color="#64748B">OpenPencil Design Engineering</Text>
    <Text size={13} color="#64748B">Confidential · Internal Review</Text>
  </Frame>
</Frame>`
  }
]

export function listStarterTemplates(): readonly StarterTemplate[] {
  return STARTER_TEMPLATES
}

export function getStarterTemplate(id: string): StarterTemplate | undefined {
  const normalized = id.trim().toLowerCase()
  return STARTER_TEMPLATES.find((template) => template.id === normalized)
}
