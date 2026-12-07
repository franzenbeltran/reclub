-- Seed data for Reclub demo
-- NOTE: map auth users to players by setting players.auth_user_id after creating Auth users.

insert into public.clubs (id,name,logo_text,logo_bg,logo_color) values
('c-mad','Mad Lads Pickleball','MAD','#2b3a99','#ffffff'),
('c-rally','The Rally Point Club','RALLY','#ecfdf5','#15803d'),
('c-court','Court District Cebu','COURT','#ffffff','#1e3a8a'),
('c-xcourt','X COURT CEBU','XCOURT','#111827','#facc15'),
('c-dink','DINK SPOT','DINK','#eff6ff','#1d4ed8'),
('c-norte','Norte Uno Pickleball Club','NORTE','#ea580c','#ffffff'),
('c-luzz','Luzz Pro Tour','LUZZ','#9333ea','#ffffff'),
('c-reclub','Reclub Vs. The World','RECLUB','#0284c7','#ffffff')
on conflict (id) do nothing;

insert into public.players (id,display_name,initials,avatar_color,club_id,club_name,location,dupr,kudos_base,email) values
('p-1','CK','CK','#1d4ed8','c-mad','Mad Lads Pickleball','Cebu City',3.85,'{"driving":48,"serve":39,"dinking":27,"volley":34,"dropShot":22,"sportsmanship":31}','ck@example.com'),
('p-2','Gunaseelan','GU','#7c3aed','c-mad','Mad Lads Pickleball','Cebu City',3.45,'{"driving":24,"serve":46,"dinking":38,"volley":29,"dropShot":35,"sportsmanship":42}','guna@example.com'),
('p-3','Jhapet Tayo','JT','#0f766e','c-mad','Mad Lads Pickleball','Mandaue, Cebu',3.30,'{"driving":41,"serve":32,"dinking":21,"volley":37,"dropShot":19,"sportsmanship":36}','jhapet@example.com'),
('p-4','Christian','CH','#059669','c-rally','The Rally Point Club','Cebu City',3.20,'{"driving":36,"serve":28,"dinking":44,"volley":25,"dropShot":41,"sportsmanship":30}','christian@example.com'),
('p-5','hana','HA','#db2777','c-mad','Mad Lads Pickleball','Cebu City',3.10,'{"driving":18,"serve":29,"dinking":47,"volley":31,"dropShot":39,"sportsmanship":51}','hana@example.com'),
('p-6','Swenth Ash Peter Fernandez','SF','#3b38f2','c-mad','Mad Lads Pickleball','Consolacion, Cebu',3.15,'{"driving":33,"serve":35,"dinking":28,"volley":30,"dropShot":26,"sportsmanship":38}','swenth@example.com'),
('p-7','Marco Reyes','MR','#ea580c','c-xcourt','X COURT CEBU','Lapu-Lapu, Cebu',3.60,'{"driving":52,"serve":44,"dinking":19,"volley":40,"dropShot":17,"sportsmanship":24}','marco@example.com'),
('p-8','Aline Morales','AM','#9333ea','c-luzz','Luzz Pro Tour','Cebu / Vietnam Tour',4.50,'{"driving":45,"serve":50,"dinking":54,"volley":49,"dropShot":52,"sportsmanship":47}','aline@example.com'),
('p-9','Hai Nguyen','HN','#0284c7','c-reclub','Reclub Vs. The World','Vietnam Tour',4.40,'{"driving":55,"serve":48,"dinking":43,"volley":46,"dropShot":44,"sportsmanship":49}','hai@example.com'),
('p-10','Miguel Tan','MT','#4b5563','c-court','Court District Cebu','Cebu City',2.95,'{"driving":22,"serve":38,"dinking":16,"volley":18,"dropShot":14,"sportsmanship":29}','miguel@example.com'),
('p-11','Paolo Mendoza','PM','#0891b2','c-mad','Mad Lads Pickleball','Cebu City',3.55,'{"driving":29,"serve":21,"dinking":26,"volley":17,"dropShot":24,"sportsmanship":33}','paolo@example.com'),
('p-12','Bea Santos','BS','#c026d3','c-rally','The Rally Point Club','Mandaue, Cebu',3.90,'{"driving":34,"serve":41,"dinking":38,"volley":27,"dropShot":31,"sportsmanship":44}','bea@example.com'),
('p-13','Andrea Lim','AL','#65a30d','c-xcourt','X COURT CEBU','Lapu-Lapu, Cebu',3.15,'{"driving":19,"serve":27,"dinking":36,"volley":22,"dropShot":28,"sportsmanship":31}','andrea@example.com'),
('p-14','Nico Villanueva','NV','#b45309','c-court','Court District Cebu','Talisay, Cebu',2.85,'{"driving":14,"serve":18,"dinking":23,"volley":12,"dropShot":16,"sportsmanship":25}','nico@example.com'),
('p-15','Trisha Go','TG','#be185d','c-dink','DINK SPOT','Cebu City',3.40,'{"driving":26,"serve":32,"dinking":41,"volley":24,"dropShot":35,"sportsmanship":39}','trisha@example.com'),
('p-16','Coach Jun','CJ','#334155','c-mad','Mad Lads Pickleball','Cebu City',4.05,'{"driving":47,"serve":43,"dinking":39,"volley":45,"dropShot":41,"sportsmanship":52}','coachjun@example.com'),
('p-17','Ella Ramos','ER','#7e22ce','c-norte','Norte Uno Pickleball Club','Consolacion, Cebu',3.00,'{"driving":17,"serve":25,"dinking":33,"volley":19,"dropShot":27,"sportsmanship":35}','ella@example.com'),
('p-18','Marco Diaz','MD','#0d9488','c-mad','Mad Lads Pickleball','Mandaue, Cebu',3.65,'{"driving":31,"serve":28,"dinking":22,"volley":30,"dropShot":20,"sportsmanship":28}','marcod@example.com')
on conflict (id) do nothing;

-- Upcoming discover meets (relative to today for convenient testing)
insert into public.meets (id,club_id,organizer_id,title,description,sport,tag,venue,location,starts_at,ends_at,time_label,date_label,fee,max_players,distance_km,status,logo_text,logo_bg,logo_color,source) values
('m-1','c-court','p-10','‼️ ₱150 | ALL LEVELS + ₱300 CASH...','Open play session at Court District Cebu. Fee covers court time — bring your own paddle and water.','Pickleball','Social','Court District Cebu','Court District Cebu', date_trunc('day', now()) + interval '15 hours 55 minutes', date_trunc('day', now()) + interval '18 hours 55 minutes','3:55 PM','Today',150,22,3.4,'open','COURT','#ffffff','#1e3a8a','discover'),
('m-2','c-rally','p-4','DUPR MENS (NR - 3.0) | ROTATING...','Competitive rotating doubles for men NR-3.0.','Pickleball','Social','The Courts Of Cebu','The Courts Of Cebu', date_trunc('day', now()) + interval '15 hours 55 minutes', date_trunc('day', now()) + interval '18 hours 55 minutes','3:55 PM','Today',150,10,7.4,'open','RALLY','#ecfdf5','#15803d','discover'),
('m-3','c-rally','p-4','DUPR WOMENS (NR - 3.0) | ROTAT...','Competitive rotating doubles for women NR-3.0.','Pickleball','Social','The Courts Of Cebu','The Courts Of Cebu', date_trunc('day', now()) + interval '15 hours 55 minutes', date_trunc('day', now()) + interval '18 hours 55 minutes','3:55 PM','Today',150,10,7.4,'open','RALLY','#ecfdf5','#15803d','discover'),
('m-4','c-xcourt','p-7','₱150 | 5C3H | Thursday XCOURT...','Thursday open play at XCOURT.','Pickleball','Social','XCOURT','XCOURT', date_trunc('day', now()) + interval '16 hours', date_trunc('day', now()) + interval '19 hours','4:00 PM','Today',150,50,16.0,'open','XCOURT','#111827','#facc15','discover'),
('m-5','c-dink','p-15','Thursday Open Play Doubles','Doubles open play at DINK SPOT.','Pickleball','Doubles','DINK SPOT','DINK SPOT', date_trunc('day', now()) + interval '16 hours', date_trunc('day', now()) + interval '19 hours','4:00 PM','Today',150,24,7.0,'open','DINK','#eff6ff','#1d4ed8','discover'),
('m-6','c-mad','p-1','FRIDAY NIGHT LIGHTS | ALL LEVELS','Friday night lights at Mad Lads.','Pickleball','Social','Mad Lads Pickleball','Mad Lads Pickleball', date_trunc('day', now()) + interval '1 day 18 hours', date_trunc('day', now()) + interval '1 day 21 hours','6:00 PM','Tomorrow',150,24,4.1,'open','MAD','#2b3a99','#ffffff','discover')
on conflict (id) do nothing;

-- Historical meets
insert into public.meets (id,club_id,organizer_id,title,description,sport,tag,venue,location,starts_at,ends_at,time_label,date_label,fee,max_players,distance_km,status,logo_text,logo_bg,logo_color,source) values
('h-1','c-mad','p-1','FRIDAY NIGHT LIGHTS','Friday open play at Mad Lads. Four courts, rotating doubles, all levels welcome. Fee covers 3 hours of court time.','Pickleball','Social','Mad Lads Pickleball','Cebu City','2026-11-13 18:00:00+08','2026-11-13 21:00:00+08','6:00 PM – 9:00 PM','Nov 13',150,16,4.1,'ended','MAD','#2b3a99','#ffffff','past'),
('h-2','c-mad','p-4','Friday Night Lights','Late session for the night owls. Fast rotating doubles with a winner-stays format.','Pickleball','Social','Mad Lads Pickleball','Cebu City','2026-11-13 21:00:00+08','2026-11-13 23:00:00+08','9:00 PM – 11:00 PM','Nov 13',150,12,4.1,'ended','MAD','#2b3a99','#ffffff','past'),
('h-3','c-mad','p-2','FRIDAY NIGHT LIGHTS','Weekly Friday meet. Beginner-friendly first hour, then open doubles.','Pickleball','Social','Mad Lads Pickleball','Cebu City','2026-11-06 18:00:00+08','2026-11-06 21:00:00+08','6:00 PM – 9:00 PM','Nov 6',150,16,4.1,'ended','MAD','#2b3a99','#ffffff','past'),
('h-4','c-mad','p-3','Friday Night Lights','Midweek make-up session. Three hours of social doubles and a mini round-robin.','Pickleball','Social','Mad Lads Pickleball','Cebu City','2026-11-04 19:00:00+08','2026-11-04 22:00:00+08','7:00 PM – 10:00 PM','Nov 4',150,16,4.1,'ended','MAD','#2b3a99','#ffffff','past')
on conflict (id) do nothing;

-- Participants (includes m-1 joined example)
insert into public.meet_participants (meet_id,player_id,is_joined,is_waitlisted,payment_status) values
('m-1','p-6',false,false,'unpaid'),
('h-1','p-1',true,false,'paid'),('h-1','p-2',true,false,'paid'),('h-1','p-3',true,false,'unpaid'),('h-1','p-5',true,false,'paid'),('h-1','p-6',true,false,'paid'),('h-1','p-11',true,false,'unpaid'),('h-1','p-12',true,false,'paid'),('h-1','p-16',true,false,'waived'),
('h-2','p-4',true,false,'paid'),('h-2','p-6',true,false,'paid'),('h-2','p-7',true,false,'paid'),('h-2','p-10',true,false,'unpaid'),('h-2','p-13',true,false,'paid'),('h-2','p-14',true,false,'waived'),('h-2','p-15',true,false,'unpaid'),('h-2','p-17',true,false,'paid'),
('h-3','p-1',true,false,'paid'),('h-3','p-2',true,false,'waived'),('h-3','p-4',true,false,'paid'),('h-3','p-5',true,false,'paid'),('h-3','p-6',true,false,'paid'),('h-3','p-11',true,false,'paid'),('h-3','p-12',true,false,'unpaid'),('h-3','p-18',true,false,'paid'),
('h-4','p-2',true,false,'paid'),('h-4','p-3',true,false,'waived'),('h-4','p-6',true,false,'paid'),('h-4','p-10',true,false,'unpaid'),('h-4','p-13',true,false,'paid'),('h-4','p-15',true,false,'paid'),('h-4','p-16',true,false,'paid'),('h-4','p-17',true,false,'unpaid'),('h-4','p-18',true,false,'paid')
on conflict (meet_id,player_id) do nothing;

-- Matches
insert into public.matches (id,meet_id,round,court,winner,games) values
('h1-r1','h-1',1,'Court 1','A','[[11,8],[9,11],[11,7]]'),
('h1-r2','h-1',1,'Court 2','A','[[11,5],[11,9]]'),
('h1-r3','h-1',2,'Court 1','B','[[7,11],[11,9],[9,11]]'),
('h2-r1','h-2',1,'Court 3','A','[[11,9],[11,6]]'),
('h2-r2','h-2',1,'Court 4','A','[[8,11],[11,9],[12,10]]'),
('h2-r3','h-2',2,'Court 3','B','[[11,7],[9,11],[7,11]]'),
('h3-r1','h-3',1,'Court 1','A','[[11,6],[11,8]]'),
('h3-r2','h-3',1,'Court 2','B','[[10,12],[11,8],[11,13]]'),
('h3-r3','h-3',2,'Court 1','A','[[11,9],[8,11],[11,5]]'),
('h4-r1','h-4',1,'Court 2','A','[[9,11],[11,7],[11,9]]'),
('h4-r2','h-4',1,'Court 3','A','[[11,4],[11,6]]')
on conflict (id) do nothing;

insert into public.match_players (match_id,player_id,team) values
('h1-r1','p-1','A'),('h1-r1','p-11','A'),('h1-r1','p-2','B'),('h1-r1','p-16','B'),
('h1-r2','p-3','A'),('h1-r2','p-12','A'),('h1-r2','p-5','B'),('h1-r2','p-6','B'),
('h1-r3','p-1','A'),('h1-r3','p-6','A'),('h1-r3','p-3','B'),('h1-r3','p-16','B'),
('h2-r1','p-6','A'),('h2-r1','p-15','A'),('h2-r1','p-7','B'),('h2-r1','p-13','B'),
('h2-r2','p-4','A'),('h2-r2','p-17','A'),('h2-r2','p-10','B'),('h2-r2','p-14','B'),
('h2-r3','p-6','A'),('h2-r3','p-7','A'),('h2-r3','p-4','B'),('h2-r3','p-15','B'),
('h3-r1','p-2','A'),('h3-r1','p-11','A'),('h3-r1','p-4','B'),('h3-r1','p-18','B'),
('h3-r2','p-1','A'),('h3-r2','p-12','A'),('h3-r2','p-5','B'),('h3-r2','p-6','B'),
('h3-r3','p-2','A'),('h3-r3','p-6','A'),('h3-r3','p-1','B'),('h3-r3','p-18','B'),
('h4-r1','p-3','A'),('h4-r1','p-15','A'),('h4-r1','p-2','B'),('h4-r1','p-18','B'),
('h4-r2','p-6','A'),('h4-r2','p-16','A'),('h4-r2','p-10','B'),('h4-r2','p-17','B')
on conflict do nothing;

-- Threads
insert into public.threads (id,type,title,meet_id,club_id,avatar_type,avatar_text,avatar_color) values
('t-1','club','Mad Lads Pickleball',null,'c-mad','club','MAD LADS','#2b3a99'),
('t-2','activity','FRIDAY NIGHT LIGHTS','h-1','c-mad','ended','','#2b3a99'),
('t-3','activity','Friday Night Lights','h-2','c-mad','ended','','#2b3a99'),
('t-4','activity','FRIDAY NIGHT LIGHTS','h-3','c-mad','ended','','#2b3a99'),
('t-5','activity','Friday Night Lights','h-4','c-mad','ended','','#2b3a99'),
('t-6','direct','Christian',null,null,'person','CH','#0f766e'),
('t-7','club','norte uno',null,'c-norte','club','NORTE','#ea580c'),
('t-8','direct','Reclub Feedback',null,null,'person','RF','#4b5563')
on conflict (id) do nothing;

-- Thread members: include p-6 in all seeded threads; include relevant others for realism
insert into public.thread_members (thread_id,player_id,muted,unread) values
('t-1','p-6',false,true),('t-1','p-1',false,false),('t-1','p-3',false,false),
('t-2','p-6',true,false),('t-2','p-1',false,false),('t-2','p-2',false,false),('t-2','p-3',false,false),('t-2','p-5',false,false),('t-2','p-11',false,false),('t-2','p-12',false,false),('t-2','p-16',false,false),
('t-3','p-6',true,false),('t-3','p-4',false,false),('t-3','p-7',false,false),('t-3','p-10',false,false),('t-3','p-13',false,false),('t-3','p-14',false,false),('t-3','p-15',false,false),('t-3','p-17',false,false),
('t-4','p-6',true,false),('t-4','p-1',false,false),('t-4','p-2',false,false),('t-4','p-4',false,false),('t-4','p-5',false,false),('t-4','p-11',false,false),('t-4','p-12',false,false),('t-4','p-18',false,false),
('t-5','p-6',true,false),('t-5','p-2',false,false),('t-5','p-3',false,false),('t-5','p-10',false,false),('t-5','p-13',false,false),('t-5','p-15',false,false),('t-5','p-16',false,false),('t-5','p-17',false,false),('t-5','p-18',false,false),
('t-6','p-6',false,false),('t-6','p-4',false,false),
('t-7','p-6',false,false),
('t-8','p-6',false,false)
on conflict (thread_id,player_id) do nothing;

insert into public.messages (thread_id,sender_id,body,created_at) values
('t-1','p-3','Jhapet Tayo sent a meet: Friday Open Play at Mad Lads Pickleball.', now() - interval '1 day'),
('t-2',null,'This meet has ended. Thanks for playing!', '2026-11-13 21:05:00+08'),
('t-3','p-2','Gunaseelan: ✌️', '2026-11-13 23:05:00+08'),
('t-4',null,'Meet ended. See you next Friday!', '2026-11-06 21:05:00+08'),
('t-5',null,'Meet ended.', '2026-11-04 22:05:00+08'),
('t-6','p-4','Duwa ta ugma sa Mad Lads?', '2026-10-15 10:00:00+08'),
('t-6','p-6','Awh oo ya', '2026-10-15 10:05:00+08'),
('t-7',null,'Welcome to Norte Uno Pickleball Club!', '2026-09-24 09:00:00+08'),
('t-8',null,'Hi Swenth! Let us know what you think of the new navigation.', '2026-07-14 09:00:00+08');

-- Feed
insert into public.feed_posts (id,club_id,club_name,club_badge,author_id,author_name,is_announcement,title,body,rsvp_link,embedded_meet,created_at) values
('post-1','c-mad','Mad Lads Pickleball','MAD LADS','p-3','Jhapet Tayo',false,'FRIDAY NIGHT LIGHTS','Keep the energy high and the paddles ready. Join us this Friday at Mad Lads Pickleball for an evening of competitive and social play.','','{"day":"FRI","date":"14","time":"6:00 PM","status":"Ended","club":"MAD LADS PICKLEBALL","title":"FRIDAY NIGHT LIGHTS","location":"Mad Lads Pickleball","count":"9/12","extra":"+6"}'::jsonb, now() - interval '19 days'),
('post-2','c-mad','Mad Lads Pickleball','MAD LADS','p-5','hana',true,'DUPR Nights! 🏓','DUPR Nights! NR - 2.9 🏓 500 cash prize 💸

Thank you everyone for the great games and maximum effort! Also, congrats sir CK (8-0) for dominating the court tonight.','','null'::jsonb, now() - interval '30 days')
on conflict (id) do nothing;

insert into public.post_comments (post_id,author_id,author_name,body,created_at) values
('post-1','p-3','Jhapet Tayo','See you guys on court!', now() - interval '19 days'),
('post-1','p-4','Christian','G! Ready for DUPR night.', now() - interval '19 days'),
('post-2','p-1','CK','Thanks everyone! Great rallies tonight.', now() - interval '30 days');
