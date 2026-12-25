import type { WorkTemplateSources } from '../work-templates';

export const workTemplates: WorkTemplateSources = {
  folder: 'Templates',
  templates: {
    minutes: {
      name: 'Minutes',
      description: 'Topics, decisions and tasks from a meeting',
      neutral: { description: 'Topics, decisions and tasks' },
      example: 'Minutes team meeting',
      text: `---
date: {{date:YYYY-MM-DD}}
attendees: []
---
# {{title}}

## Topics

- 

## Decisions

- 

## Tasks

%% This is how to say who does what by when: Send the quote @Anna by {{date+7d:YYYY-MM-DD}} %%

- [ ] 
`,
    },
    project: {
      name: 'Project',
      description: 'Its own folder with goal, people, meetings and deadline',
      neutral: {
        description: 'Its own folder with goal, people and sessions',
        wording: [
          'How will you know that the project is done?',
          'How will you know that you have reached the goal?',
        ],
      },
      example: 'Website Linden Bakery',
      text: `---
status: active
client:
owner:
---
# {{title}}

## Goal

%% How will you know that the project is done? %%

## Scope

- Included:
- Not included:

## People

| Person | Role |
| --- | --- |
|  |  |

## Next steps

- [ ] 

## Risks and open questions

- 
`,
    },
    decision: {
      name: 'Decision',
      description: 'What was decided, why, and what follows from it',
      example: 'New point-of-sale system',
      text: `---
date: {{date:YYYY-MM-DD}}
status: open
people: []
---
# {{title}}

## Background

%% What is the question, and why now? %%

## Options

| Option | Pros | Cons |
| --- | --- | --- |
|  |  |  |

## Decision

%% What applies from when, and what tipped the balance? %%

## Consequences

- 
`,
    },
    guide: {
      name: 'Guide',
      description: 'A procedure step by step, so that anyone can carry it out',
      example: 'Check the backups',
      text: `---
owner:
reviewed: {{date:YYYY-MM-DD}}
---
# {{title}}

## When you need this



## Requirements

- 

## Steps

1. 

## If something goes wrong

- 
`,
    },
    onboarding: {
      name: 'Onboarding',
      description: 'Tasks from the preparation to the first month',
      neutral: { wording: ['current projects and clients', 'current work and clients'] },
      example: 'Onboarding Anna Berger',
      text: `---
start:
mentor:
---
# {{title}}

## Before the first day

- [ ] Prepare the workplace and devices
- [ ] Set up accounts and access
- [ ] Tell the team and choose a mentor

## First day

- [ ] Welcome and tour
- [ ] Test devices and access together
- [ ] Talk through the first week

## First week

- [ ] Introduce current projects and clients
- [ ] Read the most important guides
- [ ] Take on a first task

## First month

- [ ] Talk: What is going well, what is missing?
- [ ] Write down goals for the next months

## Who to ask about what

| Topic | Person |
| --- | --- |
|  |  |
`,
    },
  },
};
