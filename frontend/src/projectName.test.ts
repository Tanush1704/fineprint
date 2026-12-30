import { expect, it } from 'vitest'
import { projectName } from './projectName'

it('prefers a manual name over a business or deliverable', () => {
  expect(projectName('  Launch  ', 'Build a website for Cedar House.', 'Website')).toBe('Launch')
})
it.each([
  ['I need a website for my clothing brand, Loom', 'Loom'],
  ['Our company is called Atlas Labs. We need a logo.', 'Atlas Labs'],
  ['A dashboard for North Street Clinic with monthly charts', 'North Street Clinic'],
  ['We run Café Verde and want a new menu', 'Café Verde'],
  ['Our project “night sky” needs a brochure', 'night sky'],
  ['Build a portal for our school', 'Portal'],
  ['I need an inventory dashboard.', 'Inventory dashboard'],
  ['I need a website for my shop, but we have no name yet.', 'Website'],
  ['The project is not named yet. Please design a poster.', 'Poster'],
])('derives a title from %s', (request, expected) => {
  expect(projectName('', request)).toBe(expected)
})
it('uses an analysed deliverable before the last resort', () => {
  expect(projectName(' ', 'Can you help?', 'packaging concept')).toBe('Packaging concept')
  expect(projectName('', 'Can you help?')).toBe('Untitled Project')
})
