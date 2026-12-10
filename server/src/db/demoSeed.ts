import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { orchestrator } from '../agents/orchestrator.js';
import { env } from '../config/env.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { validateAndStoreImage } from '../services/storageService.js';
import { db } from './database.js';
import { generateDemoItemImage, type ItemVisualKind } from './demoImageGenerator.js';

interface DemoUserDef {
  key: string;
  email: string;
  role: 'student' | 'finder' | 'admin' | 'super_admin';
  fullName: string;
  phone: string;
  organization: string;
  department: string;
}

const DEMO_USERS: DemoUserDef[] = [
  {
    key: 'student',
    email: 'student@campus.edu',
    role: 'student',
    fullName: 'Aarav Mehta',
    phone: '+1-555-0101',
    organization: 'Horizon Institute of Technology',
    department: 'Computer Science',
  },
  {
    key: 'student2',
    email: 'student2@campus.edu',
    role: 'student',
    fullName: 'Priya Sharma',
    phone: '+1-555-0104',
    organization: 'Horizon Institute of Technology',
    department: 'Electrical Engineering',
  },
  {
    key: 'student3',
    email: 'student3@campus.edu',
    role: 'student',
    fullName: "Liam O'Connor",
    phone: '+1-555-0105',
    organization: 'Horizon Institute of Technology',
    department: 'Mechanical Engineering',
  },
  {
    key: 'finder',
    email: 'finder@campus.edu',
    role: 'finder',
    fullName: 'Maya Lin',
    phone: '+1-555-0102',
    organization: 'Horizon Institute of Technology',
    department: 'Campus Security & Student Volunteers',
  },
  {
    key: 'finder2',
    email: 'finder2@campus.edu',
    role: 'finder',
    fullName: 'Noah Patel',
    phone: '+1-555-0106',
    organization: 'Horizon Institute of Technology',
    department: 'Library Operations Team',
  },
  {
    key: 'finder3',
    email: 'finder3@campus.edu',
    role: 'finder',
    fullName: 'Sofia Rodriguez',
    phone: '+1-555-0107',
    organization: 'Horizon Institute of Technology',
    department: 'Student Union Staff',
  },
  {
    key: 'admin',
    email: 'admin@campus.edu',
    role: 'admin',
    fullName: 'Elena Vance',
    phone: '+1-555-0103',
    organization: 'Horizon Institute of Technology',
    department: 'Student Affairs & Lost/Found Office',
  },
  {
    key: 'superadmin',
    email: 'superadmin@campus.edu',
    role: 'super_admin',
    fullName: 'Marcus Sterling',
    phone: '+1-555-0100',
    organization: 'Horizon Institute of Technology',
    department: 'IT & Platform Governance',
  },
];

interface DemoLostDef {
  code: string;
  userKey: string;
  categorySlug: string;
  itemName: string;
  description: string;
  brand: string | null;
  color: string;
  distinctiveFeatures: string;
  daysAgo: number;
  timeLost: string;
  location: string;
  buildingBlock: string;
  visualKind: ItemVisualKind;
  isDraft?: boolean;
}

interface DemoFoundDef {
  code: string;
  userKey: string;
  categorySlug: string;
  itemName: string;
  description: string;
  brand: string | null;
  color: string;
  daysAgo: number;
  timeFound: string;
  location: string;
  buildingBlock: string;
  custodyLocation: string;
  additionalObservations: string;
  isAnonymousToPublic: boolean;
  visualKind: ItemVisualKind;
}

const DEMO_LOST_REPORTS: DemoLostDef[] = [
  // 1-20: Realistic Campus Lost Items (paired with matching/similar Found items)
  {
    code: 'LOST-DEMO-01',
    userKey: 'student',
    categorySlug: 'mobile-phones',
    itemName: 'Black Samsung Galaxy Smartphone',
    description: 'Black Samsung Galaxy S24 smartphone in a slim matte bumper case misplaced near the reading carrels.',
    brand: 'Samsung',
    color: 'Black',
    distinctiveFeatures: 'Holographic mountain sticker inside the clear back bumper and cracked corner on the glass screen protector.',
    daysAgo: 8,
    timeLost: '14:20',
    location: 'Library',
    buildingBlock: 'Central Library 2nd Floor',
    visualKind: 'smartphone',
  },
  {
    code: 'LOST-DEMO-02',
    userKey: 'student',
    categorySlug: 'laptops',
    itemName: 'Blue HP Laptop',
    description: 'Cobalt blue HP Pavilion 15-inch laptop left inside a thin sleeve after finishing a group coding session.',
    brand: 'HP',
    color: 'Blue',
    distinctiveFeatures: 'Linux penguin sticker near the trackpad and small scuff on the top right aluminum hinge.',
    daysAgo: 6,
    timeLost: '16:45',
    location: 'Computer Science Block',
    buildingBlock: 'CS Lab 204',
    visualKind: 'laptop',
  },
  {
    code: 'LOST-DEMO-03',
    userKey: 'student',
    categorySlug: 'wallets',
    itemName: 'Brown Leather Wallet',
    description: 'Classic brown bifold leather wallet dropped near the espresso counter during lunchtime rush.',
    brand: 'Fossil',
    color: 'Brown',
    distinctiveFeatures: 'Embossed initials A.M. on the inner flap and a faded blue campus shuttle pass tucked behind the ID window.',
    daysAgo: 5,
    timeLost: '12:30',
    location: 'College Canteen',
    buildingBlock: 'Student Union Ground Floor',
    visualKind: 'wallet',
  },
  {
    code: 'LOST-DEMO-04',
    userKey: 'student2',
    categorySlug: 'id-cards',
    itemName: 'College Student ID Card',
    description: 'Horizon Institute student identification badge on a navy blue neck lanyard lost near the front turnstiles.',
    brand: null,
    color: 'Blue',
    distinctiveFeatures: 'Lanyard clip has a tiny brass robotics pin attached and a barcode sticker on the back.',
    daysAgo: 4,
    timeLost: '09:15',
    location: 'College Reception',
    buildingBlock: 'Main Entrance Lobby',
    visualKind: 'id_card',
  },
  {
    code: 'LOST-DEMO-05',
    userKey: 'student',
    categorySlug: 'electronics',
    itemName: 'Black Wireless Earbuds',
    description: 'Matte black Sony WF-1000XM5 wireless earbuds inside their charging case left under row G seating.',
    brand: 'Sony',
    color: 'Black',
    distinctiveFeatures: 'Tiny silver paint dot on the bottom of the charging case and foam ear tips installed.',
    daysAgo: 7,
    timeLost: '18:00',
    location: 'Main Auditorium',
    buildingBlock: 'Auditorium Hall A',
    visualKind: 'earbuds',
  },
  {
    code: 'LOST-DEMO-06',
    userKey: 'student',
    categorySlug: 'bags',
    itemName: 'Grey Laptop Backpack',
    description: 'Heather grey Lenovo commuter laptop backpack with dual side mesh pockets forgotten after morning lecture.',
    brand: 'Lenovo',
    color: 'Grey',
    distinctiveFeatures: 'Orange paracord zipper pull on the front pocket and a wireless presenter remote inside the small pouch.',
    daysAgo: 3,
    timeLost: '11:10',
    location: 'Classroom',
    buildingBlock: 'Academic Block B - Room 108',
    visualKind: 'backpack',
  },
  {
    code: 'LOST-DEMO-07',
    userKey: 'student',
    categorySlug: 'watches',
    itemName: 'Silver Wristwatch',
    description: 'Stainless steel silver Casio analog wristwatch with a dark dial removed during track warmups.',
    brand: 'Casio',
    color: 'Silver',
    distinctiveFeatures: 'Link clasp has a noticeable scratch and the date wheel sticks slightly between 15 and 16.',
    daysAgo: 4,
    timeLost: '17:30',
    location: 'Sports Ground',
    buildingBlock: 'Athletic Pavilion',
    visualKind: 'watch',
  },
  {
    code: 'LOST-DEMO-08',
    userKey: 'student2',
    categorySlug: 'accessories',
    itemName: 'Blue Water Bottle',
    description: 'Insulated navy blue steel water bottle with a screw-top loop lid left on a study table.',
    brand: 'Hydro Flask',
    color: 'Blue',
    distinctiveFeatures: 'Dent near the bottom rim and a white mountain decal on the side.',
    daysAgo: 3,
    timeLost: '15:05',
    location: 'Library',
    buildingBlock: 'Silent Reading Room',
    visualKind: 'bottle',
  },
  {
    code: 'LOST-DEMO-09',
    userKey: 'student3',
    categorySlug: 'accessories',
    itemName: 'Black Umbrella',
    description: 'Compact windproof black folding umbrella with a curved rubber handle left by the stairwell rack.',
    brand: 'Totes',
    color: 'Black',
    distinctiveFeatures: 'Velcro strap has a small stitched blue thread repair.',
    daysAgo: 2,
    timeLost: '08:40',
    location: 'Hostel',
    buildingBlock: 'Oakwood Hostel Wing B',
    visualKind: 'umbrella',
  },
  {
    code: 'LOST-DEMO-10',
    userKey: 'student',
    categorySlug: 'keys',
    itemName: 'House Keys with Red Keychain',
    description: 'Set of three brass and silver house keys attached to a bright red silicone tag keychain.',
    brand: 'Yale',
    color: 'Red',
    distinctiveFeatures: 'Includes a small round silver bike lock key and red tag reading Apt 4B.',
    daysAgo: 2,
    timeLost: '19:15',
    location: 'Parking Area',
    buildingBlock: 'West Student Bike & Car Lot',
    visualKind: 'keys',
  },
  {
    code: 'LOST-DEMO-11',
    userKey: 'student2',
    categorySlug: 'books',
    itemName: 'Engineering Mathematics Textbook',
    description: 'Hardcover Advanced Engineering Mathematics textbook with yellow sticky tabs sticking out of chapter 7.',
    brand: 'Wiley',
    color: 'Blue',
    distinctiveFeatures: 'Owner handwritten notes in pencil on page 142 and folded corner on the syllabus card inside.',
    daysAgo: 5,
    timeLost: '13:45',
    location: 'Classroom',
    buildingBlock: 'Mathematics Hall 202',
    visualKind: 'book',
  },
  {
    code: 'LOST-DEMO-12',
    userKey: 'student3',
    categorySlug: 'electronics',
    itemName: 'White Wireless Headphones',
    description: 'White cushioned over-ear Bluetooth headphones misplaced near the oscilloscope benches.',
    brand: 'Bose',
    color: 'White',
    distinctiveFeatures: 'Faint blue ink mark on the inside of the right headband adjuster.',
    daysAgo: 3,
    timeLost: '16:10',
    location: 'Laboratory',
    buildingBlock: 'Electronics & Embedded Lab',
    visualKind: 'headphones',
  },
  {
    code: 'LOST-DEMO-13',
    userKey: 'student3',
    categorySlug: 'electronics',
    itemName: 'Scientific Calculator',
    description: 'Dark grey Casio fx-991EX scientific calculator with slide-on protective cover lost after midterms.',
    brand: 'Casio',
    color: 'Grey',
    distinctiveFeatures: 'Small piece of masking tape on the back of the slide cover with initials L.O.',
    daysAgo: 6,
    timeLost: '11:50',
    location: 'Classroom',
    buildingBlock: 'Examination Hall 1',
    visualKind: 'calculator',
  },
  {
    code: 'LOST-DEMO-14',
    userKey: 'student2',
    categorySlug: 'bags',
    itemName: 'Red College Backpack',
    description: 'Crimson red nylon college backpack containing a rain cover and charger pouch left near outdoor tables.',
    brand: 'Wildcraft',
    color: 'Red',
    distinctiveFeatures: 'Small embroidered NASA patch pinned on the upper front pocket.',
    daysAgo: 2,
    timeLost: '13:10',
    location: 'College Canteen',
    buildingBlock: 'Cafeteria Patio',
    visualKind: 'backpack',
  },
  {
    code: 'LOST-DEMO-15',
    userKey: 'student',
    categorySlug: 'watches',
    itemName: 'Smart Fitness Band',
    description: 'Black silicone strap smart fitness band that unclasped during evening soccer practice.',
    brand: 'Xiaomi',
    color: 'Black',
    distinctiveFeatures: 'Custom green pixel watch face and tiny nick on the lower bezel.',
    daysAgo: 2,
    timeLost: '18:35',
    location: 'Sports Ground',
    buildingBlock: 'Main Turf Field',
    visualKind: 'fitness_band',
  },
  {
    code: 'LOST-DEMO-16',
    userKey: 'student2',
    categorySlug: 'accessories',
    itemName: 'Black Spectacles',
    description: 'Matte black rectangular acetate eyeglasses left in a dark felt slip sleeve on a library desk.',
    brand: 'Ray-Ban',
    color: 'Black',
    distinctiveFeatures: 'Left temple hinge is slightly tighter and cleaning cloth has a green checkered pattern.',
    daysAgo: 1,
    timeLost: '20:00',
    location: 'Library',
    buildingBlock: 'Reference Section 3rd Floor',
    visualKind: 'glasses',
  },
  {
    code: 'LOST-DEMO-17',
    userKey: 'student',
    categorySlug: 'electronics',
    itemName: 'USB Flash Drive',
    description: 'Compact silver and black SanDisk 64GB USB 3.0 flash drive left plugged into a workstation PC.',
    brand: 'SanDisk',
    color: 'Black',
    distinctiveFeatures: 'Short woven black wrist loop attached and volume label PROJECTS_64G.',
    daysAgo: 1,
    timeLost: '17:20',
    location: 'Computer Science Block',
    buildingBlock: 'Programming Lab 3',
    visualKind: 'usb',
  },
  {
    code: 'LOST-DEMO-18',
    userKey: 'student3',
    categorySlug: 'electronics',
    itemName: 'Grey Power Bank',
    description: 'Slate grey 20000mAh Anker portable power bank with four blue LED indicators left by wall outlet.',
    brand: 'Anker',
    color: 'Grey',
    distinctiveFeatures: 'Short braided grey USB-C cable wrapped around it with a rubber band.',
    daysAgo: 2,
    timeLost: '14:05',
    location: 'College Canteen',
    buildingBlock: 'Student Union Mezzanine',
    visualKind: 'powerbank',
  },
  {
    code: 'LOST-DEMO-19',
    userKey: 'student2',
    categorySlug: 'accessories',
    itemName: 'Blue Lunch Box',
    description: 'Two-tier sky blue insulated bento lunch box with snap side latches left under a desk.',
    brand: 'Milton',
    color: 'Blue',
    distinctiveFeatures: 'Stainless steel folding spoon tucked inside the top compartment.',
    daysAgo: 1,
    timeLost: '13:50',
    location: 'Classroom',
    buildingBlock: 'Lecture Hall 105',
    visualKind: 'lunchbox',
  },
  {
    code: 'LOST-DEMO-20',
    userKey: 'student3',
    categorySlug: 'books',
    itemName: 'Green Notebook',
    description: 'A4 forest green spiral-bound grid notebook containing thermodynamics sketches and lab data.',
    brand: 'Classmate',
    color: 'Green',
    distinctiveFeatures: 'First page has a neatly drawn circuit diagram and a blue bookmark ribbon.',
    daysAgo: 1,
    timeLost: '16:30',
    location: 'Main Auditorium',
    buildingBlock: 'Auditorium Balcony',
    visualKind: 'notebook',
  },
  // 21-24: Unmatched Lost Items (deliberately no matching found counterpart)
  {
    code: 'LOST-DEMO-21',
    userKey: 'student',
    categorySlug: 'accessories',
    itemName: 'Purple Water Bottle',
    description: 'Tall lavender purple insulated thermos flask dropped near the west campus shuttle shelter.',
    brand: 'Contigo',
    color: 'Purple',
    distinctiveFeatures: 'Silicone boot at the base and floral sticker near the cap.',
    daysAgo: 5,
    timeLost: '09:50',
    location: 'Parking Area',
    buildingBlock: 'Shuttle Stop 2',
    visualKind: 'bottle',
  },
  {
    code: 'LOST-DEMO-22',
    userKey: 'student2',
    categorySlug: 'electronics',
    itemName: 'Red Calculator',
    description: 'Ruby red Texas Instruments TI-84 graphing calculator left after statistics workshop.',
    brand: 'Texas Instruments',
    color: 'Red',
    distinctiveFeatures: 'Protective rubber bumper and initials P.S. engraved on the battery lid.',
    daysAgo: 4,
    timeLost: '15:40',
    location: 'Laboratory',
    buildingBlock: 'Statistics Lab',
    visualKind: 'calculator',
  },
  {
    code: 'LOST-DEMO-23',
    userKey: 'student3',
    categorySlug: 'watches',
    itemName: 'Golden Wristwatch',
    description: 'Gold-tone dress wristwatch with thin leather strap misplaced after graduation rehearsal.',
    brand: 'Titan',
    color: 'Gold',
    distinctiveFeatures: 'Roman numeral face and engraved date on the stainless caseback.',
    daysAgo: 7,
    timeLost: '19:00',
    location: 'Main Auditorium',
    buildingBlock: 'Backstage Green Room',
    visualKind: 'watch',
  },
  {
    code: 'LOST-DEMO-24',
    userKey: 'student2',
    categorySlug: 'books',
    itemName: 'White Notebook',
    description: 'Crisp white hardcover dotted bullet journal misplaced near the campus bookstore counter.',
    brand: 'Moleskine',
    color: 'White',
    distinctiveFeatures: 'Elastic closure band is slightly frayed and contains watercolor swatches at the back.',
    daysAgo: 3,
    timeLost: '11:20',
    location: 'College Reception',
    buildingBlock: 'Bookstore Atrium',
    visualKind: 'notebook',
  },
  // 25: Draft report example
  {
    code: 'LOST-DEMO-25',
    userKey: 'student',
    categorySlug: 'clothing',
    itemName: 'Navy Blue Campus Hoodie',
    description: 'Heavyweight navy cotton pullover hoodie possibly left in the student lounge.',
    brand: 'Champion',
    color: 'Blue',
    distinctiveFeatures: 'Missing metal aglet on the left drawstring.',
    daysAgo: 1,
    timeLost: '18:00',
    location: 'Hostel',
    buildingBlock: 'Common Lounge',
    visualKind: 'backpack',
    isDraft: true,
  },
];

const DEMO_FOUND_REPORTS: DemoFoundDef[] = [
  // 1-20: Realistic Campus Found Items matching pairs
  {
    code: 'FOUND-DEMO-01',
    userKey: 'finder',
    categorySlug: 'mobile-phones',
    itemName: 'Black Samsung Smartphone',
    description: 'Found a black Samsung Galaxy smartphone in a bumper case on a study carrel desk near the library.',
    brand: 'Samsung',
    color: 'Black',
    daysAgo: 7,
    timeFound: '16:10',
    location: 'Library',
    buildingBlock: 'Central Library 2nd Floor',
    custodyLocation: 'Central Library Circulation Security Desk',
    additionalObservations: 'Holographic mountain sticker inside clear bumper case; cracked corner on screen protector.',
    isAnonymousToPublic: false,
    visualKind: 'smartphone',
  },
  {
    code: 'FOUND-DEMO-02',
    userKey: 'finder2',
    categorySlug: 'laptops',
    itemName: 'Blue HP Laptop',
    description: 'Cobalt blue HP laptop in a sleeve left unattended next to workstation 14 in the computer laboratory.',
    brand: 'HP',
    color: 'Blue',
    daysAgo: 5,
    timeFound: '18:15',
    location: 'Computer Science Block',
    buildingBlock: 'CS Lab 204',
    custodyLocation: 'Campus Security Vault - Locker 2',
    additionalObservations: 'Linux penguin sticker near the trackpad and minor scuff on the top right hinge.',
    isAnonymousToPublic: false,
    visualKind: 'laptop',
  },
  {
    code: 'FOUND-DEMO-03',
    userKey: 'finder3',
    categorySlug: 'wallets',
    itemName: 'Brown Leather Wallet',
    description: 'Brown leather bifold wallet turned in from the seating booths in the college canteen.',
    brand: 'Fossil',
    color: 'Brown',
    daysAgo: 4,
    timeFound: '13:45',
    location: 'College Canteen',
    buildingBlock: 'Student Union Ground Floor',
    custodyLocation: 'Student Union Lost & Found Counter',
    additionalObservations: 'Initials A.M. embossed inside flap and faded blue shuttle pass in ID slot.',
    isAnonymousToPublic: false,
    visualKind: 'wallet',
  },
  {
    code: 'FOUND-DEMO-04',
    userKey: 'finder',
    categorySlug: 'id-cards',
    itemName: 'Student ID Card',
    description: 'University student ID card attached to a blue lanyard picked up near the main entrance reception.',
    brand: null,
    color: 'Blue',
    daysAgo: 3,
    timeFound: '10:30',
    location: 'College Reception',
    buildingBlock: 'Main Entrance Lobby',
    custodyLocation: 'Main Reception Front Desk',
    additionalObservations: 'Has a tiny brass robotics pin on the lanyard clip and barcode sticker on reverse.',
    isAnonymousToPublic: true,
    visualKind: 'id_card',
  },
  {
    code: 'FOUND-DEMO-05',
    userKey: 'finder2',
    categorySlug: 'electronics',
    itemName: 'Black Wireless Earbuds',
    description: 'Black Sony wireless earbuds inside charging case recovered under seats in the main auditorium.',
    brand: 'Sony',
    color: 'Black',
    daysAgo: 6,
    timeFound: '20:10',
    location: 'Main Auditorium',
    buildingBlock: 'Auditorium Hall A',
    custodyLocation: 'Auditorium AV Control Room',
    additionalObservations: 'Tiny silver paint dot on bottom of charging case with foam ear tips.',
    isAnonymousToPublic: false,
    visualKind: 'earbuds',
  },
  {
    code: 'FOUND-DEMO-06',
    userKey: 'finder3',
    categorySlug: 'bags',
    itemName: 'Grey Laptop Backpack',
    description: 'Grey Lenovo backpack left behind on a back row desk inside the classroom building.',
    brand: 'Lenovo',
    color: 'Grey',
    daysAgo: 2,
    timeFound: '13:00',
    location: 'Classroom',
    buildingBlock: 'Academic Block B - Room 108',
    custodyLocation: 'Academic Block B Porter Office',
    additionalObservations: 'Orange paracord zipper pull on front pocket; wireless presenter remote inside small pouch.',
    isAnonymousToPublic: false,
    visualKind: 'backpack',
  },
  {
    code: 'FOUND-DEMO-07',
    userKey: 'finder',
    categorySlug: 'watches',
    itemName: 'Silver Wristwatch',
    description: 'Silver metallic analog wristwatch found on the concrete bench beside the sports ground track.',
    brand: 'Casio',
    color: 'Silver',
    daysAgo: 3,
    timeFound: '18:50',
    location: 'Sports Ground',
    buildingBlock: 'Athletic Pavilion',
    custodyLocation: 'Sports Complex Supervisor Desk',
    additionalObservations: 'Clasp has a diagonal scratch and date display sits near 15/16.',
    isAnonymousToPublic: false,
    visualKind: 'watch',
  },
  {
    code: 'FOUND-DEMO-08',
    userKey: 'finder2',
    categorySlug: 'accessories',
    itemName: 'Navy Drinking Bottle',
    description: 'Insulated navy steel drinking flask collected from the study tables near the campus atrium.',
    brand: null,
    color: 'Navy',
    daysAgo: 0,
    timeFound: '17:40',
    location: 'Student Union Atrium',
    buildingBlock: 'Union West',
    custodyLocation: 'Library Lost Property Shelf',
    additionalObservations: 'Small dent near base rim and white mountain sticker on side.',
    isAnonymousToPublic: true,
    visualKind: 'bottle',
  },
  {
    code: 'FOUND-DEMO-09',
    userKey: 'finder3',
    categorySlug: 'accessories',
    itemName: 'Black Folding Umbrella',
    description: 'Black compact umbrella with curved handle found near the hostel bicycle stand.',
    brand: 'Totes',
    color: 'Black',
    daysAgo: 1,
    timeFound: '10:20',
    location: 'Hostel',
    buildingBlock: 'Oakwood Hostel Wing B',
    custodyLocation: 'Oakwood Warden Desk',
    additionalObservations: 'Blue thread repair stitched along the velcro strap.',
    isAnonymousToPublic: false,
    visualKind: 'umbrella',
  },
  {
    code: 'FOUND-DEMO-10',
    userKey: 'finder',
    categorySlug: 'keys',
    itemName: 'Keys with Red Keychain',
    description: 'Keyring holding three keys with a bright red silicone tag found in the parking area.',
    brand: 'Yale',
    color: 'Red',
    daysAgo: 1,
    timeFound: '20:05',
    location: 'Parking Area',
    buildingBlock: 'West Student Bike & Car Lot',
    custodyLocation: 'Campus Security Gatehouse',
    additionalObservations: 'Round silver bike lock key included; red tag labeled Apt 4B.',
    isAnonymousToPublic: false,
    visualKind: 'keys',
  },
  {
    code: 'FOUND-DEMO-11',
    userKey: 'finder2',
    categorySlug: 'books',
    itemName: 'Applied Mathematics Textbook',
    description: 'Blue hardcover college math textbook with colorful page tabs left near lecture benches.',
    brand: null,
    color: 'Navy',
    daysAgo: 0,
    timeFound: '15:10',
    location: 'Science Building Lobby',
    buildingBlock: 'Science Wing',
    custodyLocation: 'Math Department Reception',
    additionalObservations: 'Handwritten pencil derivations on page 142 and folded syllabus card inside.',
    isAnonymousToPublic: false,
    visualKind: 'book',
  },
  {
    code: 'FOUND-DEMO-12',
    userKey: 'finder3',
    categorySlug: 'electronics',
    itemName: 'Off-White Over-Ear Headset',
    description: 'Light padded Bluetooth stereo headset found on a workbench inside the electronics area.',
    brand: null,
    color: 'Ivory',
    daysAgo: 0,
    timeFound: '18:30',
    location: 'Engineering Workshop',
    buildingBlock: 'Block D',
    custodyLocation: 'Lab Technician Cabinet 1',
    additionalObservations: 'Small blue ink smudge on inside of right headband slider.',
    isAnonymousToPublic: true,
    visualKind: 'headphones',
  },
  {
    code: 'FOUND-DEMO-13',
    userKey: 'finder',
    categorySlug: 'electronics',
    itemName: 'Scientific Calculator',
    description: 'Grey Casio scientific calculator with protective slide case discovered in the examination hall.',
    brand: 'Casio',
    color: 'Grey',
    daysAgo: 5,
    timeFound: '14:00',
    location: 'Classroom',
    buildingBlock: 'Examination Hall 1',
    custodyLocation: 'Exam Office Desk',
    additionalObservations: 'Piece of masking tape on rear cover marked L.O.',
    isAnonymousToPublic: false,
    visualKind: 'calculator',
  },
  {
    code: 'FOUND-DEMO-14',
    userKey: 'finder2',
    categorySlug: 'bags',
    itemName: 'Red Backpack',
    description: 'Red college backpack found sitting beside an outdoor bench near the cafeteria.',
    brand: 'Wildcraft',
    color: 'Red',
    daysAgo: 1,
    timeFound: '14:30',
    location: 'College Canteen',
    buildingBlock: 'Cafeteria Patio',
    custodyLocation: 'Student Union Lost & Found Counter',
    additionalObservations: 'Embroidered space patch pinned on the upper front pocket.',
    isAnonymousToPublic: false,
    visualKind: 'backpack',
  },
  {
    code: 'FOUND-DEMO-15',
    userKey: 'finder3',
    categorySlug: 'watches',
    itemName: 'Charcoal Activity Tracker',
    description: 'Dark silicone strap activity tracker watch picked up near the campus track field.',
    brand: null,
    color: 'Charcoal',
    daysAgo: 0,
    timeFound: '19:45',
    location: 'Campus Gym',
    buildingBlock: 'Athletic Annex',
    custodyLocation: 'Sports Complex Supervisor Desk',
    additionalObservations: 'Green pixel watch face and tiny nick on bottom bezel.',
    isAnonymousToPublic: false,
    visualKind: 'fitness_band',
  },
  {
    code: 'FOUND-DEMO-16',
    userKey: 'finder',
    categorySlug: 'accessories',
    itemName: 'Black Spectacles',
    description: 'Pair of black rectangular frame spectacles in a felt sleeve found in the library.',
    brand: 'Ray-Ban',
    color: 'Black',
    daysAgo: 0,
    timeFound: '09:30',
    location: 'Library',
    buildingBlock: 'Reference Section 3rd Floor',
    custodyLocation: 'Library Lost Property Shelf',
    additionalObservations: 'Includes green checkered microfiber cloth inside the dark sleeve.',
    isAnonymousToPublic: false,
    visualKind: 'glasses',
  },
  {
    code: 'FOUND-DEMO-17',
    userKey: 'finder2',
    categorySlug: 'electronics',
    itemName: 'USB Drive',
    description: 'Black and silver SanDisk USB flash drive retrieved from computer laboratory workstation.',
    brand: 'SanDisk',
    color: 'Black',
    daysAgo: 0,
    timeFound: '10:15',
    location: 'Computer Science Block',
    buildingBlock: 'Programming Lab 3',
    custodyLocation: 'CS Lab Admin Desk',
    additionalObservations: 'Woven black wrist lanyard attached; drive labeled PROJECTS_64G.',
    isAnonymousToPublic: false,
    visualKind: 'usb',
  },
  {
    code: 'FOUND-DEMO-18',
    userKey: 'finder3',
    categorySlug: 'electronics',
    itemName: 'Grey Power Bank',
    description: 'Grey high-capacity Anker power bank found plugged into a charging station in the canteen.',
    brand: 'Anker',
    color: 'Grey',
    daysAgo: 1,
    timeFound: '15:25',
    location: 'College Canteen',
    buildingBlock: 'Student Union Mezzanine',
    custodyLocation: 'Student Union Lost & Found Counter',
    additionalObservations: 'Braided grey USB-C cable wrapped around with rubber band.',
    isAnonymousToPublic: true,
    visualKind: 'powerbank',
  },
  {
    code: 'FOUND-DEMO-19',
    userKey: 'finder',
    categorySlug: 'accessories',
    itemName: 'Blue Lunch Box',
    description: 'Blue two-compartment bento lunch box retrieved from under desk row 3 in the classroom.',
    brand: 'Milton',
    color: 'Blue',
    daysAgo: 0,
    timeFound: '11:00',
    location: 'Classroom',
    buildingBlock: 'Lecture Hall 105',
    custodyLocation: 'Academic Block A Reception',
    additionalObservations: 'Folding stainless spoon inside top lid compartment.',
    isAnonymousToPublic: false,
    visualKind: 'lunchbox',
  },
  {
    code: 'FOUND-DEMO-20',
    userKey: 'finder2',
    categorySlug: 'books',
    itemName: 'Green Notebook',
    description: 'Green spiral grid notebook left on a seat in the auditorium balcony.',
    brand: 'Classmate',
    color: 'Green',
    daysAgo: 0,
    timeFound: '12:10',
    location: 'Main Auditorium',
    buildingBlock: 'Auditorium Balcony',
    custodyLocation: 'Auditorium Lost & Found Box',
    additionalObservations: 'First page has circuit sketch and blue ribbon bookmark.',
    isAnonymousToPublic: false,
    visualKind: 'notebook',
  },
  // 21-24: Unmatched Found Items (no corresponding lost item)
  {
    code: 'FOUND-DEMO-21',
    userKey: 'finder3',
    categorySlug: 'bags',
    itemName: 'Green Canvas Backpack',
    description: 'Olive green canvas drawstring backpack left outside the campus greenhouse.',
    brand: 'Decathlon',
    color: 'Green',
    daysAgo: 4,
    timeFound: '16:00',
    location: 'Laboratory',
    buildingBlock: 'Botany Annex',
    custodyLocation: 'Campus Security Front Desk',
    additionalObservations: 'Contains a spare pair of gardening gloves.',
    isAnonymousToPublic: false,
    visualKind: 'backpack',
  },
  {
    code: 'FOUND-DEMO-22',
    userKey: 'finder',
    categorySlug: 'electronics',
    itemName: 'Portable Bluetooth Speaker',
    description: 'Cylindrical red portable wireless speaker found on the amphitheater steps.',
    brand: 'JBL',
    color: 'Red',
    daysAgo: 3,
    timeFound: '19:30',
    location: 'Main Auditorium',
    buildingBlock: 'Outdoor Amphitheater',
    custodyLocation: 'Campus Security Front Desk',
    additionalObservations: 'Slight scuff on the rubber base ring.',
    isAnonymousToPublic: false,
    visualKind: 'speaker',
  },
  {
    code: 'FOUND-DEMO-23',
    userKey: 'finder2',
    categorySlug: 'clothing',
    itemName: 'Brown Leather Belt',
    description: 'Brown leather belt with brushed steel buckle left inside the gym changing room.',
    brand: 'Levis',
    color: 'Brown',
    daysAgo: 2,
    timeFound: '11:45',
    location: 'Sports Ground',
    buildingBlock: 'Gymnasium Locker Room',
    custodyLocation: 'Sports Complex Supervisor Desk',
    additionalObservations: 'Size 34 stamped on underside near buckle.',
    isAnonymousToPublic: false,
    visualKind: 'belt',
  },
  {
    code: 'FOUND-DEMO-24',
    userKey: 'student', // Student 1 also acted as finder for one item so dashboard shows Found Submissions > 0
    categorySlug: 'clothing',
    itemName: 'White Athletic Sports Shoes',
    description: 'Pair of clean white running sports shoes in a mesh bag found near the basketball court.',
    brand: 'Nike',
    color: 'White',
    daysAgo: 1,
    timeFound: '18:20',
    location: 'Sports Ground',
    buildingBlock: 'Outdoor Courts',
    custodyLocation: 'Sports Complex Supervisor Desk',
    additionalObservations: 'Size US 10 with blue replacement insoles.',
    isAnonymousToPublic: false,
    visualKind: 'shoes',
  },
];

function dateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export async function resetDemoData(): Promise<void> {
  if (env.nodeEnv === 'production') {
    throw new Error('Refusing to reset database in production environment.');
  }

  await db.init();
  await db.query(`
    TRUNCATE TABLE
      disputes,
      recovery_messages,
      recovery_history,
      recovery_requests,
      verification_answers,
      verification_questions,
      match_scores,
      potential_matches,
      item_embeddings,
      image_analysis,
      item_images,
      lost_reports,
      found_reports,
      notifications,
      notification_preferences,
      agent_executions,
      workflow_events,
      audit_logs,
      user_tokens,
      profiles,
      users
    CASCADE
  `);

  const uploadImagesDir = path.join(env.uploadDir, 'item-images');
  if (fs.existsSync(uploadImagesDir)) {
    fs.rmSync(uploadImagesDir, { recursive: true, force: true });
  }
}

export async function seedDemoData(): Promise<{
  usersCount: number;
  lostCreated: number;
  foundCreated: number;
  matchesTotal: number;
  verificationsCreated: number;
  recoveriesCreated: number;
}> {
  if (env.nodeEnv === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Demo seeding is disabled in production.');
  }

  await db.init();

  const rolesRes = await db.query<{ id: string; name: string }>('SELECT id, name FROM roles');
  const roleMap = new Map(rolesRes.rows.map((r) => [r.name, r.id]));

  const catsRes = await db.query<{ id: string; slug: string }>('SELECT id, slug FROM categories');
  const catMap = new Map(catsRes.rows.map((c) => [c.slug, c.id]));

  const passwordHash = await bcrypt.hash('Detective@2026!', 10);
  const userMap = new Map<string, string>();

  // 1. Idempotently upsert all 8 demo users
  for (const u of DEMO_USERS) {
    const existing = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [u.email]);
    if (existing.rows.length > 0) {
      userMap.set(u.key, existing.rows[0].id);
      continue;
    }

    const roleId = roleMap.get(u.role);
    if (!roleId) continue;

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO users (role_id, email, password_hash, is_email_verified, is_active)
       VALUES ($1, $2, $3, TRUE, TRUE)
       RETURNING id`,
      [roleId, u.email, passwordHash]
    );
    const uid = inserted.rows[0].id;
    userMap.set(u.key, uid);

    await db.query(
      `INSERT INTO profiles (user_id, full_name, phone, organization, department)
       VALUES ($1, $2, $3, $4, $5)`,
      [uid, u.fullName, u.phone, u.organization, u.department]
    );
    await db.query('INSERT INTO notification_preferences (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [uid]);
  }

  // 2. Idempotently create Lost Reports with real generated PNG images
  let lostCreated = 0;
  const lostCodeToId = new Map<string, string>();

  for (let idx = 0; idx < DEMO_LOST_REPORTS.length; idx++) {
    const item = DEMO_LOST_REPORTS[idx];
    const existing = await db.query<{ id: string }>('SELECT id FROM lost_reports WHERE report_code = $1', [item.code]);
    if (existing.rows.length > 0) {
      lostCodeToId.set(item.code, existing.rows[0].id);
      continue;
    }

    const userId = userMap.get(item.userKey)!;
    const categoryId = catMap.get(item.categorySlug)!;
    const dateLost = dateDaysAgo(item.daysAgo);

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO lost_reports (
        report_code, user_id, category_id, item_name, description, brand, color,
        distinctive_features, date_lost, time_lost, last_known_location, building_block,
        contact_preference, status, is_draft, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'in_app', $13, $14,
        NOW() - ($15 || ' days')::interval, NOW() - ($15 || ' days')::interval
      ) RETURNING id`,
      [
        item.code,
        userId,
        categoryId,
        item.itemName,
        item.description,
        item.brand,
        item.color,
        item.distinctiveFeatures,
        dateLost,
        item.timeLost,
        item.location,
        item.buildingBlock,
        item.isDraft ? 'DRAFT' : 'LOST_REPORTED',
        Boolean(item.isDraft),
        String(item.daysAgo),
      ]
    );
    const reportId = inserted.rows[0].id;
    lostCodeToId.set(item.code, reportId);
    lostCreated += 1;

    const pngBuffer = await generateDemoItemImage(item.visualKind, item.color, idx);
    const stored = await validateAndStoreImage(
      {
        buffer: pngBuffer,
        originalname: `${item.code.toLowerCase()}.png`,
        mimetype: 'image/png',
        size: pngBuffer.length,
      },
      'lost',
      reportId
    );

    const imgInsert = await db.query<{ id: string }>(
      `INSERT INTO item_images (
        report_type, lost_report_id, storage_provider, storage_path, public_url,
        original_filename, mime_type, file_size_bytes, width, height, is_primary
      ) VALUES ('lost', $1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
      RETURNING id`,
      [
        reportId,
        stored.storageProvider,
        stored.storagePath,
        stored.publicUrl,
        stored.originalFilename,
        stored.mimeType,
        stored.fileSizeBytes,
        stored.width,
        stored.height,
      ]
    );

    if (!item.isDraft) {
      await orchestrator.handleReportSubmitted({
        reportType: 'lost',
        reportId,
        userId,
        itemName: item.itemName,
        uploadedImages: [{ imageId: imgInsert.rows[0].id, mimeType: stored.mimeType, buffer: pngBuffer }],
        idempotencyNonce: 'demo-seed',
      });
    }
  }

  // 3. Idempotently create Found Reports with real PNG images & trigger REAL Matching Engine
  let foundCreated = 0;
  const foundCodeToId = new Map<string, string>();

  for (let idx = 0; idx < DEMO_FOUND_REPORTS.length; idx++) {
    const item = DEMO_FOUND_REPORTS[idx];
    const existing = await db.query<{ id: string }>('SELECT id FROM found_reports WHERE report_code = $1', [item.code]);
    if (existing.rows.length > 0) {
      foundCodeToId.set(item.code, existing.rows[0].id);
      continue;
    }

    const userId = userMap.get(item.userKey)!;
    const categoryId = catMap.get(item.categorySlug)!;
    const dateFound = dateDaysAgo(item.daysAgo);

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO found_reports (
        report_code, user_id, category_id, item_name, description, brand, color,
        date_found, time_found, found_location, building_block, custody_location,
        additional_observations, is_anonymous_to_public, status, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'FOUND_REPORTED',
        NOW() - ($15 || ' days')::interval, NOW() - ($15 || ' days')::interval
      ) RETURNING id`,
      [
        item.code,
        userId,
        categoryId,
        item.itemName,
        item.description,
        item.brand,
        item.color,
        dateFound,
        item.timeFound,
        item.location,
        item.buildingBlock,
        item.custodyLocation,
        item.additionalObservations,
        item.isAnonymousToPublic,
        String(item.daysAgo),
      ]
    );
    const reportId = inserted.rows[0].id;
    foundCodeToId.set(item.code, reportId);
    foundCreated += 1;

    const pngBuffer = await generateDemoItemImage(item.visualKind, item.color, idx + 1);
    const stored = await validateAndStoreImage(
      {
        buffer: pngBuffer,
        originalname: `${item.code.toLowerCase()}.png`,
        mimetype: 'image/png',
        size: pngBuffer.length,
      },
      'found',
      reportId
    );

    const imgInsert = await db.query<{ id: string }>(
      `INSERT INTO item_images (
        report_type, found_report_id, storage_provider, storage_path, public_url,
        original_filename, mime_type, file_size_bytes, width, height, is_primary
      ) VALUES ('found', $1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
      RETURNING id`,
      [
        reportId,
        stored.storageProvider,
        stored.storagePath,
        stored.publicUrl,
        stored.originalFilename,
        stored.mimeType,
        stored.fileSizeBytes,
        stored.width,
        stored.height,
      ]
    );

    await orchestrator.handleReportSubmitted({
      reportType: 'found',
      reportId,
      userId,
      itemName: item.itemName,
      uploadedImages: [{ imageId: imgInsert.rows[0].id, mimeType: stored.mimeType, buffer: pngBuffer }],
      idempotencyNonce: 'demo-seed',
    });
  }

  // 4. Advance real Verification & Recovery Workflows on intentional pairs (only if newly seeded / not already progressed)
  const adminId = userMap.get('admin')!;

  async function findPairMatch(lostCode: string, foundCode: string) {
    const lId = lostCodeToId.get(lostCode);
    const fId = foundCodeToId.get(foundCode);
    if (!lId || !fId) return null;
    const res = await db.query<{
      id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
      lost_report_id: string;
      found_report_id: string;
    }>(
      `SELECT pm.id, pm.status, lr.user_id AS claimant_user_id, fr.user_id AS finder_user_id,
              pm.lost_report_id, pm.found_report_id
       FROM potential_matches pm
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       WHERE pm.lost_report_id = $1 AND pm.found_report_id = $2`,
      [lId, fId]
    );
    return res.rows[0] || null;
  }

  async function setAllStatuses(matchId: string, lostId: string, foundId: string, status: string) {
    await db.query('UPDATE potential_matches SET status = $1, updated_at = NOW() WHERE id = $2', [status, matchId]);
    await db.query('UPDATE lost_reports SET status = $1, updated_at = NOW() WHERE id = $2', [status, lostId]);
    await db.query('UPDATE found_reports SET status = $1, updated_at = NOW() WHERE id = $2', [status, foundId]);
  }

  // Scenario A: LOST-DEMO-01 (Black Samsung Smartphone) -> Verified, Dual-Confirmed, RECOVERED & CLOSED
  const pair1 = await findPairMatch('LOST-DEMO-01', 'FOUND-DEMO-01');
  if (pair1 && pair1.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair1.id,
      claimantUserId: pair1.claimant_user_id,
      finderUserId: pair1.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair1.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair1.id,
      claimantUserId: pair1.claimant_user_id,
      finderUserId: pair1.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'Samsung phone with holographic mountain sticker inside clear bumper and cracked corner screen protector',
      })),
    });

    await db.query(
      `UPDATE recovery_requests
       SET status = 'CLOSED', handover_location = 'Central Library Circulation Security Desk',
           handover_notes = 'Identity verified with student ID at desk.',
           claimant_confirmed = TRUE, claimant_confirmed_at = NOW() - INTERVAL '2 days',
           finder_confirmed = TRUE, finder_confirmed_at = NOW() - INTERVAL '2 days',
           admin_approved_by = $1, admin_approved_at = NOW() - INTERVAL '3 days',
           closed_at = NOW() - INTERVAL '2 days', updated_at = NOW()
       WHERE match_id = $2`,
      [adminId, pair1.id]
    );
    const rec1 = await db.query<{ id: string }>('SELECT id FROM recovery_requests WHERE match_id = $1', [pair1.id]);
    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, 'VERIFICATION_APPROVED', 'HANDOVER_PENDING', $2, 'user', 'Scheduled pickup at Library Security Desk'),
              ($1, 'HANDOVER_PENDING', 'RECOVERED', $2, 'user', 'Both claimant and finder confirmed handover'),
              ($1, 'RECOVERED', 'CLOSED', $2, 'user', 'Recovery completed and report closed')`,
      [rec1.rows[0].id, pair1.claimant_user_id]
    );
    await db.query(
      `INSERT INTO recovery_messages (recovery_request_id, sender_user_id, message_text)
       VALUES ($1, $2, 'Hi! I can stop by the Central Library security desk at 4 PM today.'),
              ($1, $3, 'Great, the desk officer has the phone ready in locker 1.')`,
      [rec1.rows[0].id, pair1.claimant_user_id, pair1.finder_user_id]
    );
    await setAllStatuses(pair1.id, pair1.lost_report_id, pair1.found_report_id, 'CLOSED');
  }

  // Scenario B: LOST-DEMO-05 (Black Wireless Earbuds) -> Dual-Confirmed RECOVERED
  const pair5 = await findPairMatch('LOST-DEMO-05', 'FOUND-DEMO-05');
  if (pair5 && pair5.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair5.id,
      claimantUserId: pair5.claimant_user_id,
      finderUserId: pair5.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair5.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair5.id,
      claimantUserId: pair5.claimant_user_id,
      finderUserId: pair5.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'Sony charging case with tiny silver paint dot on bottom and foam ear tips',
      })),
    });

    await db.query(
      `UPDATE recovery_requests
       SET status = 'RECOVERED', handover_location = 'Auditorium AV Control Room',
           handover_notes = 'Picked up after afternoon seminar.',
           claimant_confirmed = TRUE, claimant_confirmed_at = NOW() - INTERVAL '1 day',
           finder_confirmed = TRUE, finder_confirmed_at = NOW() - INTERVAL '1 day',
           admin_approved_by = $1, admin_approved_at = NOW() - INTERVAL '1 day',
           updated_at = NOW()
       WHERE match_id = $2`,
      [adminId, pair5.id]
    );
    const rec5 = await db.query<{ id: string }>('SELECT id FROM recovery_requests WHERE match_id = $1', [pair5.id]);
    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, 'VERIFICATION_APPROVED', 'HANDOVER_PENDING', $2, 'user', 'Handover scheduled at Auditorium AV Control Room'),
              ($1, 'HANDOVER_PENDING', 'RECOVERED', $3, 'user', 'Finder and claimant confirmed item return')`,
      [rec5.rows[0].id, pair5.claimant_user_id, pair5.finder_user_id]
    );
    await setAllStatuses(pair5.id, pair5.lost_report_id, pair5.found_report_id, 'RECOVERED');
  }

  // Scenario C: LOST-DEMO-03 (Brown Leather Wallet) -> HANDOVER_PENDING (Claimant confirmed, awaiting Finder final confirmation)
  const pair3 = await findPairMatch('LOST-DEMO-03', 'FOUND-DEMO-03');
  if (pair3 && pair3.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair3.id,
      claimantUserId: pair3.claimant_user_id,
      finderUserId: pair3.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair3.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair3.id,
      claimantUserId: pair3.claimant_user_id,
      finderUserId: pair3.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'Fossil wallet with initials A.M. embossed inside flap and faded blue shuttle pass',
      })),
    });

    await db.query(
      `UPDATE recovery_requests
       SET status = 'HANDOVER_PENDING', handover_location = 'Student Union Lost & Found Counter',
           handover_notes = 'Scheduled for 2:30 PM handover at Student Union.',
           claimant_confirmed = TRUE, claimant_confirmed_at = NOW() - INTERVAL '3 hours',
           finder_confirmed = FALSE,
           admin_approved_by = $1, admin_approved_at = NOW() - INTERVAL '5 hours',
           updated_at = NOW()
       WHERE match_id = $2`,
      [adminId, pair3.id]
    );
    const rec3 = await db.query<{ id: string }>('SELECT id FROM recovery_requests WHERE match_id = $1', [pair3.id]);
    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, 'VERIFICATION_APPROVED', 'HANDOVER_PENDING', $2, 'user', 'Claimant confirmed pickup; awaiting finder confirmation')`,
      [rec3.rows[0].id, pair3.claimant_user_id]
    );
    await db.query(
      `INSERT INTO recovery_messages (recovery_request_id, sender_user_id, message_text)
       VALUES ($1, $2, 'I verified my initials and picked up the wallet from the counter. Please confirm handover on your end!')`,
      [rec3.rows[0].id, pair3.claimant_user_id]
    );
    await setAllStatuses(pair3.id, pair3.lost_report_id, pair3.found_report_id, 'HANDOVER_PENDING');
  }

  // Scenario D: LOST-DEMO-10 (House Keys) -> VERIFICATION_APPROVED -> HANDOVER_PENDING (no confirmations yet)
  const pair10 = await findPairMatch('LOST-DEMO-10', 'FOUND-DEMO-10');
  if (pair10 && pair10.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair10.id,
      claimantUserId: pair10.claimant_user_id,
      finderUserId: pair10.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair10.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair10.id,
      claimantUserId: pair10.claimant_user_id,
      finderUserId: pair10.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'Yale keys with silver bike lock key and red tag labeled Apt 4B',
      })),
    });
    await db.query(
      `UPDATE recovery_requests
       SET status = 'HANDOVER_PENDING', handover_location = 'Campus Security Gatehouse',
           handover_notes = 'Ready for pickup at West Gatehouse desk.',
           admin_approved_by = $1, admin_approved_at = NOW(), updated_at = NOW()
       WHERE match_id = $2`,
      [adminId, pair10.id]
    );
    await setAllStatuses(pair10.id, pair10.lost_report_id, pair10.found_report_id, 'HANDOVER_PENDING');
  }

  // Scenario E: LOST-DEMO-02 (Blue HP Laptop) -> Vague partial answer -> ADMIN_REVIEW_REQUIRED
  const pair2 = await findPairMatch('LOST-DEMO-02', 'FOUND-DEMO-02');
  if (pair2 && pair2.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair2.id,
      claimantUserId: pair2.claimant_user_id,
      finderUserId: pair2.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair2.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair2.id,
      claimantUserId: pair2.claimant_user_id,
      finderUserId: pair2.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'It is a blue HP laptop with a small sticker near the keyboard.',
      })),
    });
  }

  // Scenario F: LOST-DEMO-07 (Silver Wristwatch) -> Incorrect answer attempt 1 -> ADMIN_REVIEW_REQUIRED
  const pair7 = await findPairMatch('LOST-DEMO-07', 'FOUND-DEMO-07');
  if (pair7 && pair7.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair7.id,
      claimantUserId: pair7.claimant_user_id,
      finderUserId: pair7.finder_user_id,
    });
    const qs = await db.query<{ id: string }>('SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order', [pair7.id]);
    await orchestrator.evaluateVerificationSubmission({
      matchId: pair7.id,
      claimantUserId: pair7.claimant_user_id,
      finderUserId: pair7.finder_user_id,
      attemptNumber: 1,
      answers: qs.rows.map((q) => ({
        questionId: q.id,
        answerText: 'It is a brand new black digital smartwatch with zero scratches.',
      })),
    });
  }

  // Scenario G: LOST-DEMO-06 (Grey Laptop Backpack) -> VERIFICATION_PENDING (awaiting student answers in UI)
  const pair6 = await findPairMatch('LOST-DEMO-06', 'FOUND-DEMO-06');
  if (pair6 && pair6.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair6.id,
      claimantUserId: pair6.claimant_user_id,
      finderUserId: pair6.finder_user_id,
    });
  }

  // Scenario H: LOST-DEMO-04 (College Student ID Card) -> VERIFICATION_IN_PROGRESS
  const pair4 = await findPairMatch('LOST-DEMO-04', 'FOUND-DEMO-04');
  if (pair4 && pair4.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair4.id,
      claimantUserId: pair4.claimant_user_id,
      finderUserId: pair4.finder_user_id,
    });
    await db.query(`UPDATE recovery_requests SET status = 'VERIFICATION_IN_PROGRESS', updated_at = NOW() WHERE match_id = $1`, [
      pair4.id,
    ]);
    await setAllStatuses(pair4.id, pair4.lost_report_id, pair4.found_report_id, 'VERIFICATION_IN_PROGRESS');
  }

  // Scenario I: LOST-DEMO-13 (Scientific Calculator) -> DISPUTED
  const pair13 = await findPairMatch('LOST-DEMO-13', 'FOUND-DEMO-13');
  if (pair13 && pair13.status === 'POTENTIAL_MATCH') {
    await orchestrator.startOwnershipVerification({
      matchId: pair13.id,
      claimantUserId: pair13.claimant_user_id,
      finderUserId: pair13.finder_user_id,
    });
    const rec13 = await db.query<{ id: string }>('SELECT id FROM recovery_requests WHERE match_id = $1', [pair13.id]);
    await db.query(`UPDATE recovery_requests SET status = 'DISPUTED', updated_at = NOW() WHERE id = $1`, [rec13.rows[0].id]);
    await db.query(
      `INSERT INTO disputes (match_id, recovery_request_id, raised_by_user_id, reason, description, status)
       VALUES ($1, $2, $3, 'Conflicting model edition details', 'Claimant states fx-991ES Plus whereas found desk item is fx-991EX.', 'OPEN')`,
      [pair13.id, rec13.rows[0].id, pair13.claimant_user_id]
    );
    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, 'VERIFICATION_PENDING', 'DISPUTED', $2, 'user', 'Dispute opened regarding calculator edition')`,
      [rec13.rows[0].id, pair13.claimant_user_id]
    );
    await createNotification({
      userId: adminId,
      type: 'DISPUTE_OPENED',
      title: 'Dispute opened on Scientific Calculator',
      message: 'A claimant opened a dispute regarding calculator edition details. Review in Admin Disputes.',
      relatedEntityType: 'potential_matches',
      relatedEntityId: pair13.id,
      dedupeKey: `dispute:${pair13.id}`,
    });
    await setAllStatuses(pair13.id, pair13.lost_report_id, pair13.found_report_id, 'DISPUTED');
  }

  await recordAuditLog({
    actorUserId: userMap.get('superadmin')!,
    actorRole: 'super_admin',
    action: 'DEMO_DATA_SEEDED',
    resourceType: 'database',
    details: { lostCreated, foundCreated },
  });

  const [usersRes, matchesRes, verRes, recRes] = await Promise.all([
    db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users'),
    db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM potential_matches'),
    db.query<{ count: string }>('SELECT COUNT(DISTINCT match_id)::text AS count FROM verification_questions'),
    db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM recovery_requests'),
  ]);

  return {
    usersCount: Number(usersRes.rows[0]?.count || 0),
    lostCreated,
    foundCreated,
    matchesTotal: Number(matchesRes.rows[0]?.count || 0),
    verificationsCreated: Number(verRes.rows[0]?.count || 0),
    recoveriesCreated: Number(recRes.rows[0]?.count || 0),
  };
}
