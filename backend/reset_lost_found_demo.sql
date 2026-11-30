-- =====================================================================
-- CampusConnect AI - Fast Demo Data Reset (Lost & Found Module)
-- Database: campusconnect_db
-- Use this script in phpMyAdmin or MySQL CLI to instantly wipe test
-- data and reload clean, realistic demo items for your presentation.
-- =====================================================================

USE `campusconnect_db`;

SET FOREIGN_KEY_CHECKS = 0;

-- 1. Wipe previous test records
DELETE FROM `lost_found_claim`;
DELETE FROM `lost_found_item`;
ALTER TABLE `lost_found_claim` AUTO_INCREMENT = 1;
ALTER TABLE `lost_found_item` AUTO_INCREMENT = 1;

-- 2. Insert clean, realistic demo items
INSERT INTO `lost_found_item` (
  `id`, `item_type`, `title`, `category`, `description`, `color`, 
  `location`, `date_lost_or_found`, `photo`, `image_hash`, `status`, 
  `reported_by_name`, `reported_by_email`, `reported_by_id`, 
  `secret_verification_question`, `secret_verification_answer`, 
  `created_at`, `updated_at`
) VALUES
-- Item 1: Found Wallet (Primary Live Demo Item)
(
  1, 'FOUND', 'Black leather wallet', 'WALLET', 
  'Genuine black leather bifold wallet found on a 3rd floor study desk in the Central Library. Contains student cards and cash.', 
  'Black', 'Central Library 3rd Floor', '2026-11-20', '', NULL, 'OPEN', 
  'Library Security', 'security@campusconnect.local', 'SEC-01', 
  'What card is in the front slot?', 'North South University Student ID', 
  '2026-11-20 10:15:00.000000', '2026-11-20 10:15:00.000000'
),

-- Item 2: Lost Wallet (Matches Item 1 with 94%+ score!)
(
  2, 'LOST', 'Men black leather wallet', 'WALLET', 
  'Lost my black leather wallet while studying in the central library near the window desks.', 
  'Black', 'Library', '2026-11-20', '', NULL, 'OPEN', 
  'Tawhid Hasan', 'tawhid@northsouth.edu', '2413054042', 
  'What distinctive cards are inside?', 'Student ID and City Bank Card', 
  '2026-11-20 11:30:00.000000', '2026-11-20 11:30:00.000000'
),

-- Item 3: Found Electronics (Open)
(
  3, 'FOUND', 'Apple AirPods Pro 2nd Gen', 'ELECTRONICS', 
  'White Apple AirPods Pro with MagSafe charging case found on the cafeteria bench.', 
  'White', 'Campus Cafeteria', '2026-11-21', '', NULL, 'OPEN', 
  'Student Affairs', 'affairs@campusconnect.local', 'STA-04', 
  'What is engraved on the charging case lid or what color is the silicone case?', 'Engraved initials TH', 
  '2026-11-21 14:00:00.000000', '2026-11-21 14:00:00.000000'
),

-- Item 4: Found Water Bottle (CLAIM_PENDING amber badge demo)
(
  4, 'FOUND', 'Hydro Flask 32oz Water Bottle', 'BOTTLE', 
  'Cobalt blue insulated stainless steel water bottle left behind in the sports complex bleachers.', 
  'Cobalt Blue', 'Gymnasium / Sports Complex', '2026-11-19', '', NULL, 'CLAIM_PENDING', 
  'Gym Supervisor', 'gym@campusconnect.local', 'GYM-02', 
  'What stickers are on the side of the bottle?', 'GitHub and NASA stickers', 
  '2026-11-19 16:45:00.000000', '2026-11-21 09:20:00.000000'
),

-- Item 5: Found Calculator (RESOLVED green badge demo)
(
  5, 'FOUND', 'Casio fx-991EX ClassWiz Calculator', 'ELECTRONICS', 
  'Black and white scientific calculator found in computer lab 4 after CSE327 lab exam.', 
  'Black and White', 'Computer Lab 4 (NAC)', '2026-11-18', '', NULL, 'RESOLVED', 
  'Lab Instructor', 'lab@campusconnect.local', 'LAB-09', 
  'What student ID is etched on the battery cover?', 'ID 2413054042', 
  '2026-11-18 17:30:00.000000', '2026-11-19 12:00:00.000000'
),

-- Item 6: Lost ID Card (Open)
(
  6, 'LOST', 'Blue University ID Lanyard', 'ID_CARD', 
  'Navy blue NSU lanyard with student smart card and RFID access key.', 
  'Navy Blue', 'Plaza & Student Center', '2026-11-21', '', NULL, 'OPEN', 
  'Sadia Rahman', 'sadia@northsouth.edu', '2411002042', 
  'What is the full student ID number on the card?', '2411002042', 
  '2026-11-21 12:10:00.000000', '2026-11-21 12:10:00.000000'
);

-- 3. Insert claims corresponding to the demo items
INSERT INTO `lost_found_claim` (
  `id`, `item_id`, `matched_item_id`, `claimant_name`, `claimant_email`, 
  `claimant_id`, `submitted_answer`, `match_score`, `status`, 
  `admin_notes`, `created_at`
) VALUES
-- Pending Claim on Item 4
(
  1, 4, NULL, 'Fahim Ahmed', 'fahim@northsouth.edu', '2331005042', 
  'GitHub and NASA stickers on the side', 88, 'PENDING', 
  'Pending physical student ID verification at gym reception.', 
  '2026-11-21 09:20:00.000000'
),

-- Approved / Resolved Claim on Item 5
(
  2, 5, NULL, 'Tawhid Hasan', 'tawhid@northsouth.edu', '2413054042', 
  'ID 2413054042', 96, 'APPROVED', 
  'AI Approved: Correct student ID verified. Handed over to claimant.', 
  '2026-11-19 12:00:00.000000'
);

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- Demo data reset complete!
-- =====================================================================
