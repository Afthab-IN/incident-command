import type { Person, Role } from '../domain/types';

/** The people who show up in Cedarline incidents. Invented names; Cedarline is fictional. */
export const PEOPLE: Person[] = [
  { id: 'P01', name: 'Teresa Okonkwo', title: 'IT Director', dept: 'IT', site: 'AVL', phone: 'x2101' },
  {
    id: 'P02',
    name: 'Rafael Dominguez',
    title: 'Systems Administrator',
    dept: 'IT',
    site: 'AVL',
    phone: 'x2102',
  },
  {
    id: 'P03',
    name: 'Imani Brooks',
    title: 'IT Support Specialist',
    dept: 'IT',
    site: 'CLT',
    phone: 'x3110',
  },
  {
    id: 'P04',
    name: 'Gwen Halvorsen',
    title: 'Privacy and Compliance Officer',
    dept: 'Leadership',
    site: 'AVL',
    phone: 'x2140',
  },
  {
    id: 'P05',
    name: 'Owen Gallagher',
    title: 'Communications Lead',
    dept: 'Leadership',
    site: 'AVL',
    phone: 'x2155',
  },
  {
    id: 'P06',
    name: 'Samuel Achebe',
    title: 'Chief Executive Officer',
    dept: 'Leadership',
    site: 'AVL',
    phone: 'x2100',
  },
  {
    id: 'P07',
    name: 'Lauren Whitcomb',
    title: 'Medical Director',
    dept: 'Clinical',
    site: 'AVL',
    phone: 'x2120',
  },
  {
    id: 'P08',
    name: 'Daniel Ortiz-Kim',
    title: 'Chief Operating Officer',
    dept: 'Leadership',
    site: 'AVL',
    phone: 'x2110',
  },
  {
    id: 'P09',
    name: 'Nadia Rahimi',
    title: 'Practice Manager, Roanoke',
    dept: 'Front Desk',
    site: 'ROA',
    phone: 'x7201',
  },
  {
    id: 'P10',
    name: 'Tomás Herrera',
    title: 'Practice Manager, Knoxville',
    dept: 'Front Desk',
    site: 'KNX',
    phone: 'x5201',
  },
  {
    id: 'P11',
    name: 'Keisha Montgomery',
    title: 'Revenue Cycle Manager',
    dept: 'Billing & Revenue Cycle',
    site: 'RCM',
    phone: 'x9101',
  },
  {
    id: 'P12',
    name: 'Mei-Lin Zhou',
    title: 'Practice Manager, Durham',
    dept: 'Front Desk',
    site: 'DUR',
    phone: 'x4201',
  },
  { id: 'P13', name: 'Bethany Coles', title: 'HR Director', dept: 'HR', site: 'AVL', phone: 'x2160' },
  {
    id: 'P14',
    name: 'Sofia Lindqvist',
    title: 'Nurse Manager, Charlotte',
    dept: 'Clinical',
    site: 'CLT',
    phone: 'x3120',
  },
  {
    id: 'P15',
    name: 'Caleb Whitaker',
    title: 'Front Desk Lead, Greenville',
    dept: 'Front Desk',
    site: 'GVL',
    phone: 'x6105',
  },
  {
    id: 'P16',
    name: 'Yusuf Adeyemi',
    title: 'Care Coordination Lead',
    dept: 'Care Coordination',
    site: 'DUR',
    phone: 'x4130',
  },
];

/** People who can hold an incident role (the small IT team plus the leaders who step in). */
export const RESPONDERS = ['P01', 'P02', 'P03', 'P04', 'P05', 'P08', 'P11'];

/** Who normally takes each role when an incident is declared. */
export const DEFAULT_ROLES: Record<Role, string> = { ic: 'P01', comms: 'P05', ops: 'P02', scribe: 'P03' };
