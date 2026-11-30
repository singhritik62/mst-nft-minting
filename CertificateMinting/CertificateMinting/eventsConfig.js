// Frontend-only event registry for the certificate minting platform.
// Add a new object here to support a new event — no backend/admin panel needed.
// `eventId` identifies the event in URLs and legacy certificates, so it must never change
// once an event has gone live with real mints.
//
// `collegeNumber` is the college/venue ID registered on the v4 certificate contract
// (0xc7978f708596974f5b65fCC3D616a55AFBde7Ea5). Certificate, Student and College IDs are
// generated on-chain from it. Register new colleges in the admin panel at
// https://mst-nft-minting.vercel.app before adding an event here.
//
// `templateLayout` (optional) positions the name and QR on a template, as fractions of its size.
//
// `templateImageSrc` is optional. Point it at a static image under `public/`
// (e.g. "/certificate-templates/blocktalk-2026.jpeg") to use a designed
// background for that event's certificate instead of the generated gradient.
// Templated certificates are rendered at the source image's native
// resolution (see utils/renderCertificate.js) and are assumed to already
// contain the title, organizer branding, and event/college name printed in
// — only the participant's name, a verification QR, and compact footer text
// are drawn on top. If the field is omitted, or the image fails to load, the
// themed gradient background with the full generated text layout is used
// instead.
const MST_ORGANIZER = "Masterstroke Technosoft Pvt. Ltd.";
const MST_THEME = {
  primary: "#ee0000",
  secondary: "#730000",
  background: "#0c0c0c",
  accent: "#ffffff"
};

export const events = [
  {
    eventId: "campusverse-dsce-2026",
    collegeNumber: 1, // COL-0001 on the v4 contract
    name: "CampusVerse Workshop — Dayananda Sagar College of Engineering",
    date: "2026-11-30",
    dateLabel: "30 November 2026",
    venue: "Dayananda Sagar College of Engineering, Bangalore, Karnataka",
    organizer: "Masterstroke Academy",
    certificateType: "Certificate of Completion",
    status: "active",
    templateImageSrc: "/certificate-templates/dsce.png",
    // Positions as fractions of the template size (template is 3508x2480).
    templateLayout: {
      nameY: 0.4752,            // just above the gold line
      nameMaxWidth: 0.54,
      nameColor: "#8a0a1a",
      nameFont: "700 {size}px Georgia, 'Times New Roman', serif",
      nameSize: 0.042,          // of width
      qr: { x: 0.0375, y: 0.838, size: 0.065 },   // bottom-left, under the left ribbon
      footerColor: "#ffffff"
    },
    theme: MST_THEME
  },
  {
    eventId: "blocktalk-tirupati-2026",
    collegeNumber: 2, // COL-0002 on the v4 contract
    name: "BLOCKTALK by MST Blockchain — Tirupati, Andhra Pradesh",
    date: "2026-11-15",
    dateLabel: "15 November 2026",
    venue: "Tirupati, Andhra Pradesh",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/blocktalk-tirupati-2026.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-jaywant-2026",
    collegeNumber: 3, // COL-0003 on the v4 contract
    name: "CampusVerse Workshop — Jaywant College of Engineering and Polytechnic",
    date: "2026-08-31",
    dateLabel: "31 August 2026",
    venue: "Jaywant College of Engineering and Polytechnic, Pune, Maharashtra",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/jaywant.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "blocktalk-2026",
    collegeNumber: 4, // COL-0004 on the v4 contract
    name: "BLOCKTALK by MST Blockchain",
    date: "2026-08-03",
    dateLabel: "03 August 2026",
    venue: "C. Kesavan Memorial Town Hall, Kollam, Kerala",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/blocktalk-2026(2).jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-tkm-2026",
    collegeNumber: 5, // COL-0005 on the v4 contract
    name: "CampusVerse Workshop — TKM College of Engineering",
    date: "2026-08-04",
    dateLabel: "04 August 2026",
    venue: "TKM College of Engineering, Kollam, Kerala",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/tkm-college-of-engineering.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-amaljyothi-2026",
    collegeNumber: 6, // COL-0006 on the v4 contract
    name: "CampusVerse Workshop — Amal Jyothi College of Engineering",
    date: "2026-08-03",
    dateLabel: "03 August 2026",
    venue: "Amal Jyothi College of Engineering, Kanjirappally, Kottayam, Kerala",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/amal-jyothi-college-of-engineering.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-stjosephs-2026",
    collegeNumber: 7, // COL-0007 on the v4 contract
    name: "CampusVerse Workshop — St Joseph's College Of Engineering",
    date: "2026-08-03",
    dateLabel: "03 August 2026",
    venue: "St Joseph's College Of Engineering, Chennai, Tamil Nadu",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/st-josephs-college-of-engineering.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-cek-2026",
    collegeNumber: 8, // COL-0008 on the v4 contract
    name: "CampusVerse Workshop — College of Engineering Karunagappally",
    date: "2026-08-04",
    dateLabel: "04 August 2026",
    venue: "College of Engineering Karunagappally, Kollam, Kerala",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/college-of-engineering-karunagappally.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-viswajyothi-2026",
    collegeNumber: 9, // COL-0009 on the v4 contract
    name: "CampusVerse Workshop — Viswajyothi College of Engineering and Technology",
    date: "2026-08-03",
    dateLabel: "03 August 2026",
    venue: "Viswajyothi College of Engineering and Technology, Vazhakulam, Kerala",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/viswajyothi-college-of-engineering-and-technology.jpeg",
    theme: MST_THEME
  },
  {
    eventId: "campusverse-rit-2026",
    collegeNumber: 10, // COL-0010 on the v4 contract
    name: "CampusVerse Workshop — Rajarambapu Institute of Technology",
    date: "2026-08-31",
    dateLabel: "31 August 2026",
    venue: "Rajarambapu Institute of Technology, Rajaramnagar, Sangli, Maharashtra",
    organizer: MST_ORGANIZER,
    certificateType: "Participation Certificate",
    status: "active",
    templateImageSrc: "/certificate-templates/rit.jpeg",
    theme: MST_THEME
  }
];

export const getActiveEvents = () => events.filter((e) => e.status === "active");

export const getEventById = (eventId) => events.find((e) => e.eventId === eventId);
