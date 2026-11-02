-- =====================================================================
-- CampusConnect AI - MySQL Database Schema
-- Database: campusconnect_db
-- Compatibility: MySQL 5.7+, MySQL 8.0+, MariaDB 10.3+
-- Character Set: utf8mb4 / utf8mb4_unicode_ci
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `campusconnect_db`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE `campusconnect_db`;

SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------
-- 1. Table: lost_found_item
-- Represents all Lost & Found items posted by students/faculty/staff.
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `lost_found_item`;
CREATE TABLE `lost_found_item` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `item_type` VARCHAR(10) NOT NULL COMMENT 'LOST or FOUND',
  `title` VARCHAR(150) NOT NULL,
  `category` VARCHAR(30) NOT NULL DEFAULT 'OTHER',
  `description` LONGTEXT NOT NULL,
  `color` VARCHAR(50) DEFAULT NULL,
  `location` VARCHAR(120) NOT NULL,
  `date_lost_or_found` DATE NOT NULL,
  `photo` VARCHAR(100) DEFAULT NULL COMMENT 'Relative path to uploaded image',
  `image_hash` VARCHAR(64) DEFAULT NULL COMMENT 'Perceptual ImageHash for AI comparison',
  `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN, CLAIM_PENDING, RESOLVED',
  `reported_by_name` VARCHAR(100) NOT NULL DEFAULT 'Student',
  `reported_by_email` VARCHAR(254) DEFAULT NULL,
  `reported_by_id` VARCHAR(20) DEFAULT NULL,
  `secret_verification_question` VARCHAR(255) DEFAULT NULL COMMENT 'Ownership challenge question',
  `secret_verification_answer` VARCHAR(255) DEFAULT NULL COMMENT 'Expected secret answer',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `lost_found_item_image_hash_idx` (`image_hash`),
  KEY `lost_found_item_type_status_idx` (`item_type`, `status`),
  KEY `lost_found_item_category_idx` (`category`),
  KEY `lost_found_item_date_idx` (`date_lost_or_found`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. Table: lost_found_claim
-- Represents claims filed by students attempting to reclaim items.
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `lost_found_claim`;
CREATE TABLE `lost_found_claim` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `item_id` BIGINT NOT NULL COMMENT 'Target found item being claimed',
  `matched_item_id` BIGINT DEFAULT NULL COMMENT 'Corresponding lost report item if matched',
  `claimant_name` VARCHAR(100) NOT NULL,
  `claimant_email` VARCHAR(254) NOT NULL,
  `claimant_id` VARCHAR(20) DEFAULT NULL,
  `submitted_answer` LONGTEXT NOT NULL COMMENT 'Claimant answer to verification challenge',
  `match_score` INT NOT NULL DEFAULT 0 COMMENT 'AI match percentage (0-100)',
  `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING, APPROVED, REJECTED',
  `admin_notes` LONGTEXT DEFAULT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `lost_found_claim_item_id_fk` (`item_id`),
  KEY `lost_found_claim_matched_item_id_fk` (`matched_item_id`),
  KEY `lost_found_claim_status_idx` (`status`),
  CONSTRAINT `fk_claim_item` FOREIGN KEY (`item_id`) 
    REFERENCES `lost_found_item` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_claim_matched_item` FOREIGN KEY (`matched_item_id`) 
    REFERENCES `lost_found_item` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. Core Django Tables (Sessions, Auth & ContentTypes)
-- Required if running Django directly against MySQL
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `django_content_type` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `app_label` VARCHAR(100) NOT NULL,
  `model` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `django_content_type_app_label_model_uniq` (`app_label`, `model`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `django_migrations` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `app` VARCHAR(255) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `applied` DATETIME(6) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `django_session` (
  `session_key` VARCHAR(40) NOT NULL,
  `session_data` LONGTEXT NOT NULL,
  `expire_date` DATETIME(6) NOT NULL,
  PRIMARY KEY (`session_key`),
  KEY `django_session_expire_date_idx` (`expire_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. Sample Seed Data (Proposal Initial Items)
-- Matches the course specification and demo listings.
-- ---------------------------------------------------------------------
INSERT INTO `lost_found_item` (
  `id`, `item_type`, `title`, `category`, `description`, `color`, `location`, 
  `date_lost_or_found`, `status`, `reported_by_name`, `secret_verification_question`, `secret_verification_answer`
) VALUES
(1, 'LOST', 'Black leather wallet', 'WALLET', 'Men black genuine leather bifold wallet with cards and cash.', 'Black', 'Library', '2026-10-11', 'OPEN', 'Tawhid Hasan', 'What cards were inside the wallet?', 'Student ID and City Bank Debit Card'),
(2, 'FOUND', 'Black wallet', 'WALLET', 'Black leather wallet found near 3rd-floor study desk.', 'Black', 'Library desk', '2026-10-12', 'OPEN', 'Library Staff', 'what card is in the front pocket?', 'Student ID'),
(3, 'LOST', 'Student ID card', 'ID_CARD', 'University student ID card in a blue lanyard.', 'Blue', 'Cafeteria', '2026-10-12', 'OPEN', 'Student', 'What is the full student ID number?', '2413054042'),
(4, 'FOUND', 'Blue water bottle', 'BOTTLE', 'Stainless steel blue water bottle with silver cap.', 'Blue', 'Room 4B-18', '2026-10-12', 'OPEN', 'Janitor Staff', 'Is there any sticker or brand on the bottom?', 'Tupperware logo'),
(5, 'FOUND', 'Dark leather cardholder', 'WALLET', 'Slim dark brown leather card wallet with magnetic clip.', 'Dark Brown', 'Library 2nd floor', '2026-10-12', 'OPEN', 'Student Affairs Staff', 'How many cards are inside the cardholder?', '3 cards')
ON DUPLICATE KEY UPDATE `title` = VALUES(`title`);

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- End of Schema
-- =====================================================================
