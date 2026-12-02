/* Everything an engineer might want to change lives here: fields, photo slots, statuses, lists.
   Add/remove/reorder entries and the form, read-only views and PDF follow (PDF uses SECTIONS for the field grid). */
window.CFG = {
  // Preset project names (names only) for the "New project" form
  projectPresets: [
    'Desert Diamond Tucson - Food Hall & High Limit',
    'Muckleshoot Casino',
    'Spirit Mountain Casino - Sports Bar, Entry Gaming & Restrooms',
    'Gila River Casinos',
    'Table Mountain Casino - Sports Bar & Beverage Stations'
  ],
  designers: ['Exeltech/Bowman', 'TKDA', 'AHBL', 'SE Consultants', 'Other'],
  // Photo slots. req:true = needed before a connection can be submitted.
  slots: [
    { key: 'wide',    label: 'Wide / context',            req: true,  hint: 'Mark and its place in the room; gridline or landmark in frame' },
    { key: 'medium',  label: 'Medium - full connection',  req: false, hint: 'From the structure down to the decor' },
    { key: 'closeup', label: 'Fastener / anchor close-up',req: true,  hint: 'Head or marking legible' },
    { key: 'tape',    label: 'Tape measure',              req: false, hint: 'Embed depth, edge distance, spacing, offset from joist panel point' },
    { key: 'torque',  label: 'Torque / proof test',       req: false, hint: 'Only when the detail calls for it' },
    { key: 'cover',   label: 'Before cover',              req: false, hint: 'Anything that gets hidden by ceiling, soffit or finish' },
    { key: 'extra',   label: 'Other',                     req: false, hint: 'Anything else the engineer should see' }
  ],
  // Connection record fields. type: text|select|textarea|datetime|url. required:true blocks submit.
  sections: [
    { title: 'Location & identity', fields: [
      { key: 'markId',   label: 'Mark / decor ID', type: 'text', required: true, ph: 'e.g. GR D03' },
      { key: 'area',     label: 'Area / room', type: 'text', required: true, ph: 'e.g. Food Hall - Bar' },
      { key: 'gridline', label: 'Gridline', type: 'text', ph: 'e.g. 5/6' },
      { key: 'connId',   label: 'Connection ID (from engineer\'s detail)', type: 'text', ph: 'Matches the callout 1:1' }
    ]},
    { title: 'Connection', fields: [
      { key: 'category', label: 'Category', type: 'select', options: ['Structural', 'Decor'], required: true },
      { key: 'type', label: 'Connection type', type: 'select', required: true, options: [
        'Hanging rod / point', 'Wall / bolting seam', 'Embed / anchor',
        'Joist or joist girder attachment', 'Strut / trapeze', 'Spring hanger / isolator'] },
      { key: 'supportKind', label: 'Supporting member', type: 'select', options: ['Joist', 'Joist girder', 'Beam', 'Slab', 'Wall', 'Column'] },
      { key: 'supportSize', label: 'Member size (if known)', type: 'text', ph: 'e.g. 24K7, W12x26, 6" slab' }
    ]},
    { title: 'Hardware', fields: [
      { key: 'fastenerMake',  label: 'Anchor / fastener make', type: 'text' },
      { key: 'fastenerModel', label: 'Anchor / fastener model', type: 'text' },
      { key: 'fastenerDia',   label: 'Diameter', type: 'text', ph: 'e.g. 3/8"' },
      { key: 'embedDepth',    label: 'Embed depth', type: 'text', ph: 'e.g. 2-1/2"' },
      { key: 'rodSize',       label: 'Rod size', type: 'text', ph: 'e.g. 3/8" all-thread' },
      { key: 'strutType',     label: 'Strut type', type: 'text', ph: 'e.g. 1-5/8" x 1-5/8"' },
      { key: 'clipModel',     label: 'Clip / beam clamp model', type: 'text' }
    ]},
    { title: 'Design reference', fields: [
      { key: 'designer',    label: 'Designer', type: 'select', options: 'designers' },
      { key: 'calcNo',      label: 'Calc / letter number', type: 'text' },
      { key: 'calcRev',     label: 'Calc / letter revision', type: 'text' },
      { key: 'sheetDetail', label: 'Sheet / detail', type: 'text', ph: 'e.g. S-501 / 4' },
      { key: 'reviztoLink', label: 'Revizto issue link', type: 'url', ph: 'https://' }
    ]},
    { title: 'Installation', fields: [
      { key: 'installer',   label: 'Installer', type: 'text', required: true },
      { key: 'crewLead',    label: 'Crew lead', type: 'text' },
      { key: 'installDate', label: 'Install date / time', type: 'datetime', required: true }
    ]},
    { title: 'Notes & deviation', fields: [
      { key: 'notes',     label: 'Field notes', type: 'textarea' },
      { key: 'deviation', label: 'Installed differently from the detail?', type: 'select', options: ['No', 'Yes'], def: 'No' },
      { key: 'deviationDesc', label: 'Describe the deviation', type: 'textarea', showIf: { deviation: 'Yes' }, required: true }
    ]}
  ],
  status: {
    draft:          { label: 'Draft',               cls: 's-draft' },
    submitted:      { label: 'Submitted',           cls: 's-sub' },
    approved:       { label: 'Approved',            cls: 's-ok' },
    approved_noted: { label: 'Approved as Noted',   cls: 's-ok2' },
    revise:         { label: 'Revise & Resubmit',   cls: 's-rev' },
    rejected:       { label: 'Rejected',            cls: 's-rej' },
    reopened:       { label: 'Reopened (approval voided)', cls: 's-rev' }
  },
  decisions: [
    { key: 'approved',       label: 'Approved' },
    { key: 'approved_noted', label: 'Approved as Noted' },
    { key: 'revise',         label: 'Revise & Resubmit' },
    { key: 'rejected',       label: 'Rejected' }
  ],
  disclaimer: 'This report records what was installed and what the engineer of record reviewed. This app and report make no structural determination of their own.'
};
CFG.fieldList = CFG.sections.flatMap(s => s.fields);
CFG.fieldOptions = f => (typeof f.options === 'string' ? CFG[f.options] : f.options) || [];
