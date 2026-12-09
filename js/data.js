/* =========================================================
   WeClub Web App - Mock Data & State Helpers
   ========================================================= */

const DATA_VERSION = 3;
const STATE_PREFIX = "weclub_v" + DATA_VERSION + "_";

/* Message reactions (user-facing emoji, not UI icons). */
const CHAT_REACTIONS = [
  { key: "like", glyph: "\u{1F44D}", label: "Like" },
  { key: "love", glyph: "\u2764\uFE0F", label: "Love" },
  { key: "haha", glyph: "\u{1F602}", label: "Haha" },
  { key: "wow", glyph: "\u{1F62E}", label: "Wow" },
  { key: "sad", glyph: "\u{1F622}", label: "Sad" },
  { key: "angry", glyph: "\u{1F621}", label: "Angry" }
];
window.CHAT_REACTIONS = CHAT_REACTIONS;

const KUDOS_STATS = [
  { key: "all", label: "All Kudos", icon: "award" },
  { key: "driving", label: "Driving", icon: "zap" },
  { key: "serve", label: "Serve", icon: "rocket" },
  { key: "dinking", label: "Dinking", icon: "target" },
  { key: "volley", label: "Volley", icon: "shield" },
  { key: "dropShot", label: "3rd Shot Drop", icon: "droplet" },
  { key: "sportsmanship", label: "Sportsmanship", icon: "heart" }
];

const WECLUB_DATA = {
  user: {
    name: "Swenth Ash Peter Fernandez",
    initials: "SF",
    dupr: "3.15",
    location: "Cebu City, Philippines",
    meetsPlayed: 28,
    clubsCount: 4,
    clubIds: ["c-mad", "c-rally", "c-court", "c-norte"]
  },

  clubs: [
    {
      id: "c-mad",
      name: "Mad Lads Pickleball",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      description: "Cebu's home court for DUPR nights, rotating doubles, and all-level open play. Friendly games, fast rallies, and a post-match coffee crowd.",
      location: "Mad Lads Pickleball",
      city: "Cebu City"
    },
    {
      id: "c-rally",
      name: "The Rally Point Club",
      logoText: "RALLY",
      logoBg: "#ecfdf5",
      logoColor: "#15803d",
      description: "Competitive social play at The Courts Of Cebu. Weekly men's and women's DUPR sessions plus weekend open doubles.",
      location: "The Courts Of Cebu",
      city: "Cebu City"
    },
    {
      id: "c-court",
      name: "Court District Cebu",
      logoText: "COURT",
      logoBg: "#ffffff",
      logoColor: "#1e3a8a",
      description: "A community-first club running beginner clinics and high-energy all-level meets across Cebu.",
      location: "Court District Cebu",
      city: "Cebu City"
    },
    {
      id: "c-xcourt",
      name: "X COURT CEBU",
      logoText: "XCOURT",
      logoBg: "#111827",
      logoColor: "#facc15",
      description: "Big-court sessions with a competitive edge. Home of the Thursday night 5C3H rotation.",
      location: "XCOURT",
      city: "Lapu-Lapu City"
    },
    {
      id: "c-dink",
      name: "DINK SPOT",
      logoText: "DINK",
      logoBg: "#eff6ff",
      logoColor: "#1d4ed8",
      description: "A relaxed neighborhood club focused on dinking drills, social doubles, and first-timers.",
      location: "DINK SPOT",
      city: "Cebu City"
    },
    {
      id: "c-norte",
      name: "Norte Uno Pickleball Club",
      logoText: "NORTE",
      logoBg: "#ea580c",
      logoColor: "#ffffff",
      description: "North Cebu's growing pickleball family. Weekend meets and beginner-friendly open play.",
      location: "Norte Uno Pickleball",
      city: "Consolacion"
    },
    {
      id: "c-luzz",
      name: "Luzz Pro Tour",
      logoText: "LUZZ",
      logoBg: "#9333ea",
      logoColor: "#ffffff",
      description: "Tournament-style play and pro exhibitions, including the WeClub vs. The World tour stops.",
      location: "Luzz Pro Tour",
      city: "Cebu City"
    },
    {
      id: "c-reclub",
      name: "WeClub Vs. The World",
      logoText: "WECLUB",
      logoBg: "#0284c7",
      logoColor: "#ffffff",
      description: "The traveling WeClub squad. Community meets, international friendlies, and tour updates.",
      location: "WeClub Arena",
      city: "Cebu City"
    }
  ],

  venues: [
    {
      id: "v-mad",
      clubId: "c-mad",
      name: "Mad Lads Pickleball",
      address: "12 F. Ramos St, Cebu City",
      city: "Cebu City",
      lat: 10.3157,
      lng: 123.8854
    },
    {
      id: "v-rally",
      clubId: "c-rally",
      name: "The Courts Of Cebu",
      address: "8 Banilad Rd, Cebu City",
      city: "Cebu City",
      lat: 10.3320,
      lng: 123.9030
    },
    {
      id: "v-court",
      clubId: "c-court",
      name: "Court District Cebu",
      address: "45 Osmeña Blvd, Cebu City",
      city: "Cebu City",
      lat: 10.3070,
      lng: 123.9000
    },
    {
      id: "v-xcourt",
      clubId: "c-xcourt",
      name: "XCOURT",
      address: "Mactan, Lapu-Lapu City",
      city: "Lapu-Lapu City",
      lat: 10.2900,
      lng: 123.9700
    },
    {
      id: "v-dink",
      clubId: "c-dink",
      name: "DINK SPOT",
      address: "22 Gorordo Ave, Cebu City",
      city: "Cebu City",
      lat: 10.3400,
      lng: 123.8900
    },
    {
      id: "v-norte",
      clubId: "c-norte",
      name: "Norte Uno Pickleball",
      address: "Consolacion Sports Complex",
      city: "Consolacion",
      lat: 10.3800,
      lng: 123.9600
    },
    {
      id: "v-luzz",
      clubId: "c-luzz",
      name: "Luzz Pro Tour Arena",
      address: "IT Park, Cebu City",
      city: "Cebu City",
      lat: 10.3300,
      lng: 123.9070
    },
    {
      id: "v-reclub",
      clubId: "c-reclub",
      name: "WeClub Arena",
      address: "Cebu Business Park",
      city: "Cebu City",
      lat: 10.3180,
      lng: 123.9050
    }
  ],

  players: [
    {
      id: "p-1",
      name: "CK",
      initials: "CK",
      avatarColor: "#1d4ed8",
      club: "Mad Lads Pickleball",
      location: "Cebu City",
      dupr: 3.85,
      kudos: { driving: 48, serve: 39, dinking: 27, volley: 34, dropShot: 22, sportsmanship: 31 }
    },
    {
      id: "p-2",
      name: "Gunaseelan",
      initials: "GU",
      avatarColor: "#7c3aed",
      club: "Mad Lads Pickleball",
      location: "Cebu City",
      dupr: 3.45,
      kudos: { driving: 24, serve: 46, dinking: 38, volley: 29, dropShot: 35, sportsmanship: 42 }
    },
    {
      id: "p-3",
      name: "Jhapet Tayo",
      initials: "JT",
      avatarColor: "#0f766e",
      club: "Mad Lads Pickleball",
      location: "Mandaue, Cebu",
      dupr: 3.30,
      kudos: { driving: 41, serve: 32, dinking: 21, volley: 37, dropShot: 19, sportsmanship: 36 }
    },
    {
      id: "p-4",
      name: "Christian",
      initials: "CH",
      avatarColor: "#059669",
      club: "The Rally Point Club",
      location: "Cebu City",
      dupr: 3.20,
      kudos: { driving: 36, serve: 28, dinking: 44, volley: 25, dropShot: 41, sportsmanship: 30 }
    },
    {
      id: "p-5",
      name: "hana",
      initials: "HA",
      avatarColor: "#db2777",
      club: "Mad Lads Pickleball",
      location: "Cebu City",
      dupr: 3.10,
      kudos: { driving: 18, serve: 29, dinking: 47, volley: 31, dropShot: 39, sportsmanship: 51 }
    },
    {
      id: "p-6",
      name: "Swenth Ash Peter Fernandez",
      initials: "SF",
      avatarColor: "#3b38f2",
      club: "Mad Lads Pickleball",
      location: "Consolacion, Cebu",
      dupr: 3.15,
      kudos: { driving: 33, serve: 35, dinking: 28, volley: 30, dropShot: 26, sportsmanship: 38 }
    },
    {
      id: "p-7",
      name: "Marco Reyes",
      initials: "MR",
      avatarColor: "#ea580c",
      club: "X COURT CEBU",
      location: "Lapu-Lapu, Cebu",
      dupr: 3.60,
      kudos: { driving: 52, serve: 44, dinking: 19, volley: 40, dropShot: 17, sportsmanship: 24 }
    },
    {
      id: "p-8",
      name: "Aline Morales",
      initials: "AM",
      avatarColor: "#9333ea",
      club: "Luzz Pro Tour",
      location: "Cebu / Vietnam Tour",
      dupr: 4.50,
      kudos: { driving: 45, serve: 50, dinking: 54, volley: 49, dropShot: 52, sportsmanship: 47 }
    },
    {
      id: "p-9",
      name: "Hai Nguyen",
      initials: "HN",
      avatarColor: "#0284c7",
      club: "WeClub Vs. The World",
      location: "Vietnam Tour",
      dupr: 4.40,
      kudos: { driving: 55, serve: 48, dinking: 43, volley: 46, dropShot: 44, sportsmanship: 49 }
    },
    {
      id: "p-10",
      name: "Miguel Tan",
      initials: "MT",
      avatarColor: "#4b5563",
      club: "Court District Cebu",
      location: "Cebu City",
      dupr: 2.95,
      kudos: { driving: 22, serve: 38, dinking: 16, volley: 18, dropShot: 14, sportsmanship: 29 }
    },
    {
      id: "p-11",
      name: "Paolo Mendoza",
      initials: "PM",
      avatarColor: "#0891b2",
      club: "Mad Lads Pickleball",
      location: "Cebu City",
      dupr: 3.55,
      kudos: { driving: 29, serve: 21, dinking: 26, volley: 17, dropShot: 24, sportsmanship: 33 }
    },
    {
      id: "p-12",
      name: "Bea Santos",
      initials: "BS",
      avatarColor: "#c026d3",
      club: "The Rally Point Club",
      location: "Mandaue, Cebu",
      dupr: 3.90,
      kudos: { driving: 34, serve: 41, dinking: 38, volley: 27, dropShot: 31, sportsmanship: 44 }
    },
    {
      id: "p-13",
      name: "Andrea Lim",
      initials: "AL",
      avatarColor: "#65a30d",
      club: "X COURT CEBU",
      location: "Lapu-Lapu, Cebu",
      dupr: 3.15,
      kudos: { driving: 19, serve: 27, dinking: 36, volley: 22, dropShot: 28, sportsmanship: 31 }
    },
    {
      id: "p-14",
      name: "Nico Villanueva",
      initials: "NV",
      avatarColor: "#b45309",
      club: "Court District Cebu",
      location: "Talisay, Cebu",
      dupr: 2.85,
      kudos: { driving: 14, serve: 18, dinking: 23, volley: 12, dropShot: 16, sportsmanship: 25 }
    },
    {
      id: "p-15",
      name: "Trisha Go",
      initials: "TG",
      avatarColor: "#be185d",
      club: "DINK SPOT",
      location: "Cebu City",
      dupr: 3.40,
      kudos: { driving: 26, serve: 32, dinking: 41, volley: 24, dropShot: 35, sportsmanship: 39 }
    },
    {
      id: "p-16",
      name: "Coach Jun",
      initials: "CJ",
      avatarColor: "#334155",
      club: "Mad Lads Pickleball",
      location: "Cebu City",
      dupr: 4.05,
      kudos: { driving: 47, serve: 43, dinking: 39, volley: 45, dropShot: 41, sportsmanship: 52 }
    },
    {
      id: "p-17",
      name: "Ella Ramos",
      initials: "ER",
      avatarColor: "#7e22ce",
      club: "Norte Uno Pickleball Club",
      location: "Consolacion, Cebu",
      dupr: 3.00,
      kudos: { driving: 17, serve: 25, dinking: 33, volley: 19, dropShot: 27, sportsmanship: 35 }
    },
    {
      id: "p-18",
      name: "Marco Diaz",
      initials: "MD",
      avatarColor: "#0d9488",
      club: "Mad Lads Pickleball",
      location: "Mandaue, Cebu",
      dupr: 3.65,
      kudos: { driving: 31, serve: 28, dinking: 22, volley: 30, dropShot: 20, sportsmanship: 28 }
    }
  ],

  feedPosts: [
    {
      id: "post-1",
      club: "Mad Lads Pickleball",
      clubBadge: "MAD LADS",
      author: "Gunaseelan",
      time: "a month ago",
      isAnnouncement: false,
      title: "DUPR",
      body: "WEDNESDAH DUPR NIGHT ₱250/4HOURS/1COURT/ 12PAX 2.5 - 3.5 / TOP 1 player will received ₱500\n⏰ Wed, Oct 21 7:00 PM\n📍 Mad Lads Pickleball",
      rsvpLink: "https://reclub.co/m/TVUW1X",
      embeddedMeet: {
        day: "Wed",
        date: "Oct 21",
        time: "7:00 PM",
        status: "Ended",
        club: "MAD LADS PICKLEBALL",
        title: "WEDNESDAH DUPR NIGHT ₱250/4HOURS/1COURT/12PAX 2.5...",
        location: "Mad Lads Pickleball",
        count: "9/12",
        extra: "+6"
      },
      reacted: false,
      reactCount: 12,
      comments: [
        { author: "Jhapet Tayo", text: "See you guys on court!" },
        { author: "Christian", text: "G! Ready for DUPR night." }
      ]
    },
    {
      id: "post-2",
      club: "Mad Lads Pickleball",
      clubBadge: "MAD LADS",
      author: "hana",
      time: "a month ago",
      isAnnouncement: true,
      title: "DUPR Nights! 🏓",
      body: "DUPR Nights! NR - 2.9 🏓 500 cash prize 💸\n\nThank you everyone for the great games and maximum effort! Also, congrats sir CK (8-0) for dominating the court tonight.",
      rsvpLink: "",
      embeddedMeet: null,
      reacted: false,
      reactCount: 24,
      comments: [
        { author: "CK", text: "Thanks everyone! Great rallies tonight." }
      ]
    }
  ],

  inboxThreads: [
    {
      id: "t-1",
      title: "Mad Lads Pickleball",
      preview: "Jhapet Tayo sent a meet.",
      date: "Yesterday",
      category: "clubs",
      unread: true,
      muted: false,
      avatarType: "club",
      avatarText: "MAD LADS",
      avatarColor: "#2b3a99",
      messages: [
        { sender: "incoming", text: "Jhapet Tayo sent a meet: Friday Open Play at Mad Lads Pickleball." }
      ]
    },
    {
      id: "t-2",
      title: "FRIDAY NIGHT LIGHTS",
      meetId: "h-1",
      preview: "",
      date: "Nov 13",
      category: "activity",
      unread: false,
      muted: true,
      avatarType: "ended",
      messages: [
        { sender: "incoming", text: "This meet has ended. Thanks for playing!" }
      ]
    },
    {
      id: "t-3",
      title: "Friday Night Lights",
      meetId: "h-2",
      preview: "Gunaseelan: ✌️",
      date: "Nov 13",
      category: "activity",
      unread: false,
      muted: true,
      avatarType: "ended",
      messages: [
        { sender: "incoming", text: "Gunaseelan: ✌️" }
      ]
    },
    {
      id: "t-4",
      title: "FRIDAY NIGHT LIGHTS",
      meetId: "h-3",
      preview: "",
      date: "Nov 6",
      category: "activity",
      unread: false,
      muted: true,
      avatarType: "ended",
      messages: [
        { sender: "incoming", text: "Meet ended. See you next Friday!" }
      ]
    },
    {
      id: "t-5",
      title: "Friday Night Lights",
      meetId: "h-4",
      preview: "",
      date: "Nov 4",
      category: "activity",
      unread: false,
      muted: true,
      avatarType: "ended",
      messages: [
        { sender: "incoming", text: "Meet ended." }
      ]
    },
    {
      id: "t-6",
      title: "Christian",
      preview: "You: Awh oo ya",
      date: "Oct 15",
      category: "direct",
      unread: false,
      muted: false,
      avatarType: "person",
      avatarText: "CH",
      avatarColor: "#0f766e",
      messages: [
        { sender: "incoming", text: "Duwa ta ugma sa Mad Lads?" },
        { sender: "outgoing", text: "Awh oo ya" }
      ]
    },
    {
      id: "t-7",
      title: "norte uno",
      preview: "Welcome to Norte Uno Pickleball Club!",
      date: "Sep 24",
      category: "clubs",
      unread: false,
      muted: false,
      avatarType: "club",
      avatarText: "NORTE",
      avatarColor: "#ea580c",
      messages: [
        { sender: "incoming", text: "Welcome to Norte Uno Pickleball Club!" }
      ]
    },
    {
      id: "t-8",
      title: "WeClub Feedback",
      preview: "Let us know how we can improve WeClub.",
      date: "Jul 14",
      category: "direct",
      unread: false,
      muted: false,
      avatarType: "person",
      avatarText: "RF",
      avatarColor: "#4b5563",
      messages: [
        { sender: "incoming", text: "Hi Swenth! Let us know what you think of the new navigation." }
      ]
    }
  ],

  discoverDates: [],

  meets: [
    {
      id: "m-1",
      dateId: "d0",
      timeGroup: "3:55 PM",
      groupLabel: "3 meets",
      club: "COURT DISTRICT CEBU",
      logoText: "COURT",
      logoBg: "#ffffff",
      logoColor: "#1e3a8a",
      title: "‼️ ₱150 | ALL LEVELS + ₱300 CASH...",
      tag: "Social",
      location: "Court District Cebu",
      venueId: "v-court",
      joined: 1,
      max: 22,
      distance: "3.4km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    },
    {
      id: "m-2",
      dateId: "d0",
      timeGroup: "3:55 PM",
      groupLabel: "3 meets",
      club: "THE RALLY POINT CLUB",
      logoText: "RALLY",
      logoBg: "#ecfdf5",
      logoColor: "#15803d",
      title: "DUPR MENS (NR - 3.0) | ROTATING...",
      tag: "Social",
      location: "The Courts Of Cebu",
      venueId: "v-rally",
      joined: 10,
      max: 10,
      distance: "7.4km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    },
    {
      id: "m-3",
      dateId: "d0",
      timeGroup: "3:55 PM",
      groupLabel: "3 meets",
      club: "THE RALLY POINT CLUB",
      logoText: "RALLY",
      logoBg: "#ecfdf5",
      logoColor: "#15803d",
      title: "DUPR WOMENS (NR - 3.0) | ROTAT...",
      tag: "Social",
      location: "The Courts Of Cebu",
      venueId: "v-rally",
      joined: 10,
      max: 10,
      distance: "7.4km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    },
    {
      id: "m-4",
      dateId: "d0",
      timeGroup: "4:00 PM",
      groupLabel: "34 meets",
      club: "X COURT CEBU",
      logoText: "XCOURT",
      logoBg: "#111827",
      logoColor: "#facc15",
      title: "₱150 | 5C3H | Thursday XCOURT...",
      tag: "Social",
      location: "XCOURT",
      venueId: "v-xcourt",
      joined: 46,
      max: 50,
      distance: "16km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    },
    {
      id: "m-5",
      dateId: "d0",
      timeGroup: "4:00 PM",
      groupLabel: "34 meets",
      club: "DINK SPOT",
      logoText: "DINK",
      logoBg: "#eff6ff",
      logoColor: "#1d4ed8",
      title: "Thursday Open Play Doubles",
      tag: "Doubles",
      location: "DINK SPOT",
      venueId: "v-dink",
      joined: 22,
      max: 24,
      distance: "7.0km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    },
    {
      id: "m-6",
      dateId: "d1",
      timeGroup: "6:00 PM",
      groupLabel: "5 meets",
      club: "MAD LADS PICKLEBALL",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      title: "FRIDAY NIGHT LIGHTS | ALL LEVELS",
      tag: "Social",
      location: "Mad Lads Pickleball",
      venueId: "v-mad",
      joined: 14,
      max: 24,
      distance: "4.1km",
      sport: "Pickleball",
      isJoined: false,
      isWaitlisted: false
    }
  ],

  pastMeets: [
    {
      id: "h-1",
      threadId: "t-2",
      club: "MAD LADS PICKLEBALL",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      title: "FRIDAY NIGHT LIGHTS",
      status: "Ended",
      dateLabel: "Nov 13",
      time: "6:00 PM – 9:00 PM",
      venue: "Mad Lads Pickleball",
      venueId: "v-mad",
      location: "Cebu City",
      sport: "Pickleball",
      fee: 150,
      max: 16,
      organizerId: "p-1",
      description: "Friday open play at Mad Lads. Four courts, rotating doubles, all levels welcome. Fee covers 3 hours of court time.",
      participantIds: ["p-1", "p-2", "p-3", "p-5", "p-6", "p-11", "p-12", "p-16"],
      payments: {
        "p-1": "paid", "p-2": "paid", "p-3": "unpaid", "p-5": "paid",
        "p-6": "paid", "p-11": "unpaid", "p-12": "paid", "p-16": "waived"
      },
      matches: [
        { id: "h1-r1", round: 1, court: "Court 1", teamA: ["p-1", "p-11"], teamB: ["p-2", "p-16"], games: [[11, 8], [9, 11], [11, 7]], winner: "A" },
        { id: "h1-r2", round: 1, court: "Court 2", teamA: ["p-3", "p-12"], teamB: ["p-5", "p-6"], games: [[11, 5], [11, 9]], winner: "A" },
        { id: "h1-r3", round: 2, court: "Court 1", teamA: ["p-1", "p-6"], teamB: ["p-3", "p-16"], games: [[7, 11], [11, 9], [9, 11]], winner: "B" }
      ]
    },
    {
      id: "h-2",
      threadId: "t-3",
      club: "MAD LADS PICKLEBALL",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      title: "Friday Night Lights",
      status: "Ended",
      dateLabel: "Nov 13",
      time: "9:00 PM – 11:00 PM",
      venue: "Mad Lads Pickleball",
      venueId: "v-mad",
      location: "Cebu City",
      sport: "Pickleball",
      fee: 150,
      max: 12,
      organizerId: "p-4",
      description: "Late session for the night owls. Fast rotating doubles with a winner-stays format.",
      participantIds: ["p-4", "p-6", "p-7", "p-10", "p-13", "p-14", "p-15", "p-17"],
      payments: {
        "p-4": "paid", "p-6": "paid", "p-7": "paid", "p-10": "unpaid",
        "p-13": "paid", "p-14": "waived", "p-15": "unpaid", "p-17": "paid"
      },
      matches: [
        { id: "h2-r1", round: 1, court: "Court 3", teamA: ["p-6", "p-15"], teamB: ["p-7", "p-13"], games: [[11, 9], [11, 6]], winner: "A" },
        { id: "h2-r2", round: 1, court: "Court 4", teamA: ["p-4", "p-17"], teamB: ["p-10", "p-14"], games: [[8, 11], [11, 9], [12, 10]], winner: "A" },
        { id: "h2-r3", round: 2, court: "Court 3", teamA: ["p-6", "p-7"], teamB: ["p-4", "p-15"], games: [[11, 7], [9, 11], [7, 11]], winner: "B" }
      ]
    },
    {
      id: "h-3",
      threadId: "t-4",
      club: "MAD LADS PICKLEBALL",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      title: "FRIDAY NIGHT LIGHTS",
      status: "Ended",
      dateLabel: "Nov 6",
      time: "6:00 PM – 9:00 PM",
      venue: "Mad Lads Pickleball",
      venueId: "v-mad",
      location: "Cebu City",
      sport: "Pickleball",
      fee: 150,
      max: 16,
      organizerId: "p-2",
      description: "Weekly Friday meet. Beginner-friendly first hour, then open doubles.",
      participantIds: ["p-1", "p-2", "p-4", "p-5", "p-6", "p-11", "p-12", "p-18"],
      payments: {
        "p-1": "paid", "p-2": "waived", "p-4": "paid", "p-5": "paid",
        "p-6": "paid", "p-11": "paid", "p-12": "unpaid", "p-18": "paid"
      },
      matches: [
        { id: "h3-r1", round: 1, court: "Court 1", teamA: ["p-2", "p-11"], teamB: ["p-4", "p-18"], games: [[11, 6], [11, 8]], winner: "A" },
        { id: "h3-r2", round: 1, court: "Court 2", teamA: ["p-1", "p-12"], teamB: ["p-5", "p-6"], games: [[10, 12], [11, 8], [11, 13]], winner: "B" },
        { id: "h3-r3", round: 2, court: "Court 1", teamA: ["p-2", "p-6"], teamB: ["p-1", "p-18"], games: [[11, 9], [8, 11], [11, 5]], winner: "A" }
      ]
    },
    {
      id: "h-4",
      threadId: "t-5",
      club: "MAD LADS PICKLEBALL",
      logoText: "MAD",
      logoBg: "#2b3a99",
      logoColor: "#ffffff",
      title: "Friday Night Lights",
      status: "Ended",
      dateLabel: "Nov 4",
      time: "7:00 PM – 10:00 PM",
      venue: "Mad Lads Pickleball",
      venueId: "v-mad",
      location: "Cebu City",
      sport: "Pickleball",
      fee: 150,
      max: 16,
      organizerId: "p-3",
      description: "Midweek make-up session. Three hours of social doubles and a mini round-robin.",
      participantIds: ["p-2", "p-3", "p-6", "p-10", "p-13", "p-15", "p-16", "p-17", "p-18"],
      payments: {
        "p-2": "paid", "p-3": "waived", "p-6": "paid", "p-10": "unpaid",
        "p-13": "paid", "p-15": "paid", "p-16": "paid", "p-17": "unpaid", "p-18": "paid"
      },
      matches: [
        { id: "h4-r1", round: 1, court: "Court 2", teamA: ["p-3", "p-15"], teamB: ["p-2", "p-18"], games: [[9, 11], [11, 7], [11, 9]], winner: "A" },
        { id: "h4-r2", round: 1, court: "Court 3", teamA: ["p-6", "p-16"], teamB: ["p-10", "p-17"], games: [[11, 4], [11, 6]], winner: "A" }
      ]
    }
  ],

  notifications: [
    {
      id: "n-1",
      type: "invite",
      title: "Jhapet Tayo invited you to a meet",
      body: "Friday Night Lights at Mad Lads Pickleball.",
      linkPage: "discover.html",
      linkId: "m-6",
      isRead: false,
      createdAt: "2026-12-07T08:20:00.000Z"
    },
    {
      id: "n-2",
      type: "system",
      title: "Your DUPR rating was updated",
      body: "You are now rated 3.15.",
      linkPage: "players.html",
      linkId: "",
      isRead: false,
      createdAt: "2026-12-07T06:05:00.000Z"
    },
    {
      id: "n-3",
      type: "comment",
      title: "hana posted an Announcement",
      body: "New post in Mad Lads Pickleball.",
      linkPage: "feed.html",
      linkId: "post-2",
      isRead: false,
      createdAt: "2026-12-06T13:40:00.000Z"
    },
    {
      id: "n-4",
      type: "meet_update",
      title: "Court District Cebu added a meet",
      body: "A new Thursday meet is open for registration.",
      linkPage: "discover.html",
      linkId: "m-1",
      isRead: false,
      createdAt: "2026-12-06T09:15:00.000Z"
    },
    {
      id: "n-5",
      type: "message",
      title: "Christian replied to your message",
      body: "Duwa ta ugma sa Mad Lads?",
      linkPage: "inbox.html",
      linkId: "t-6",
      isRead: false,
      createdAt: "2026-12-05T11:30:00.000Z"
    }
  ]
};

/* Build a rolling 14-day date strip so player-created meets stay visible. */
function buildDiscoverDates() {
  const dates = [];
  const today = new Date();
  for (let i = 0; i < 14; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    dates.push({
      id: "d" + i,
      day: d.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(),
      num: String(d.getDate())
    });
  }
  return dates;
}

WECLUB_DATA.discoverDates = buildDiscoverDates();

/* Escape user-entered text before inserting it into markup. */
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* Only allow simple CSS colors in inline styles (prevents attribute breakout). */
function safeColor(value, fallback) {
  const v = String(value == null ? "" : value).trim();
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return v;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)$/i.test(v)) return v;
  if (/^[a-z]{3,20}$/i.test(v)) return v;
  return fallback || "#6b7280";
}
window.safeColor = safeColor;

/* Venue <option> list shared by Create Meet and Edit Meet. */
function venueOptionsHtml(selectedId, venues) {
  const list = venues && venues.length ? venues : (WECLUB_DATA.venues || []);
  const options = list.map((v) => {
    const value = v.id || v.name;
    const city = v.city || v.address || "";
    return `<option value="${escapeHtml(value)}" data-name="${escapeHtml(v.name || "")}" data-city="${escapeHtml(city)}" data-club-id="${escapeHtml(v.clubId || "")}"${value === selectedId ? " selected" : ""}>${escapeHtml(v.name || "Venue")}${city ? " · " + escapeHtml(city) : ""}</option>`;
  }).join("");
  return `<option value="">Choose a saved venue…</option>${options}`;
}
window.venueOptionsHtml = venueOptionsHtml;

/* Persisted state is versioned so updated mock data is not shadowed by stale caches. */
function clearLegacyState() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith("weclub_") && !key.startsWith(STATE_PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch (e) {}
}

clearLegacyState();

function loadState(key, fallback) {
  try {
    const raw = localStorage.getItem(STATE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function saveState(key, value) {
  try {
    localStorage.setItem(STATE_PREFIX + key, JSON.stringify(value));
  } catch (e) {}
}

/* Collapse bursts of realtime events into a single refresh. */
function debounce(fn, wait) {
  let timer = null;
  return function debounced() {
    const args = arguments;
    const self = this;
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(self, args), wait || 150);
  };
}
window.debounce = debounce;

/* Lightweight, accessible toast used instead of blocking alert() dialogs. */
function showToast(message, type) {
  if (!message) return;
  let host = document.getElementById("weclub-toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "weclub-toast-host";
    host.className = "weclub-toast-host";
    document.body.appendChild(host);
  }
  const toast = document.createElement("div");
  toast.className = "weclub-toast" + (type === "error" ? " is-error" : "");
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.textContent = message;
  host.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}
window.showToast = showToast;

/* Shared modal behaviour: Escape/backdrop close, scroll lock, focus trap. */
function initModalDismissal() {
  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function openOverlay() {
    return document.querySelector(".modal-overlay.open");
  }

  /* Lock page scroll whenever any overlay/menu is open. */
  function syncScrollLock() {
    const anyOpen = !!document.querySelector(".modal-overlay.open, .popover-menu.open, .popover-backdrop.open");
    document.body.classList.toggle("has-open-overlay", anyOpen);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-overlay.open").forEach((el) => el.classList.remove("open"));
      document
        .querySelectorAll(".popover-menu.open, .popover-backdrop.open")
        .forEach((el) => el.classList.remove("open"));
      syncScrollLock();
      return;
    }

    // Lightweight focus trap for the top-most modal.
    if (e.key !== "Tab") return;
    const overlay = openOverlay();
    if (!overlay) return;
    const nodes = Array.from(overlay.querySelectorAll(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  document.addEventListener("click", (e) => {
    if (e.target.classList && e.target.classList.contains("modal-overlay")) {
      e.target.classList.remove("open");
      syncScrollLock();
    }
  });

  // Modals are toggled with class changes all over the app, so observe the DOM
  // rather than sprinkling scroll-lock calls into every controller.
  new MutationObserver(syncScrollLock).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
    subtree: true
  });
  syncScrollLock();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initModalDismissal);
} else {
  initModalDismissal();
}
