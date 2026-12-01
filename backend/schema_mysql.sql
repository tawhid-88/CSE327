-- =====================================================================
-- CampusConnect AI - Complete MySQL Database Schema
-- Database: campusconnect_db
-- Compatibility: MySQL 5.7+, MySQL 8.0+, MariaDB 10.3+ / phpMyAdmin
-- Character Set: utf8mb4 / utf8mb4_unicode_ci
-- Generated for full project: Accounts, AI Guidance, Calendar & Events, Community, Lost & Found
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `campusconnect_db`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE `campusconnect_db`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";

-- ---------------------------------------------------------------------
-- Table: `accounts_user`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `accounts_user`;
CREATE TABLE `accounts_user` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `password` varchar(128) NOT NULL,
  `last_login` datetime(6) DEFAULT NULL,
  `is_superuser` tinyint(1) NOT NULL,
  `username` varchar(150) NOT NULL,
  `first_name` varchar(150) NOT NULL,
  `last_name` varchar(150) NOT NULL,
  `is_staff` tinyint(1) NOT NULL,
  `is_active` tinyint(1) NOT NULL,
  `date_joined` datetime(6) NOT NULL,
  `email` varchar(254) DEFAULT NULL,
  `name` varchar(200) NOT NULL,
  `picture` varchar(500) NOT NULL,
  `student_id` varchar(50) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `accounts_user_groups`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `accounts_user_groups`;
CREATE TABLE `accounts_user_groups` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `group_id` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounts_user_groups_user_id_group_id_59c0b32f_uniq` (`user_id`,`group_id`),
  KEY `accounts_user_groups_group_id_bd11a704_fk_auth_group_id` (`group_id`),
  CONSTRAINT `accounts_user_groups_group_id_bd11a704_fk_auth_group_id` FOREIGN KEY (`group_id`) REFERENCES `auth_group` (`id`),
  CONSTRAINT `accounts_user_groups_user_id_52b62117_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `accounts_user_user_permissions`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `accounts_user_user_permissions`;
CREATE TABLE `accounts_user_user_permissions` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) NOT NULL,
  `permission_id` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounts_user_user_permi_user_id_permission_id_2ab516c2_uniq` (`user_id`,`permission_id`),
  KEY `accounts_user_user_p_permission_id_113bb443_fk_auth_perm` (`permission_id`),
  CONSTRAINT `accounts_user_user_p_permission_id_113bb443_fk_auth_perm` FOREIGN KEY (`permission_id`) REFERENCES `auth_permission` (`id`),
  CONSTRAINT `accounts_user_user_p_user_id_e4f0a161_fk_accounts_` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_attachment`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_attachment`;
CREATE TABLE `ai_guidance_attachment` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `filename` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `file_data` longblob NOT NULL,
  `chat_id` bigint(20) NOT NULL,
  `message_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_guidance_attachment_chat_id_1be332bf_fk_ai_guidance_chat_id` (`chat_id`),
  KEY `ai_guidance_attachme_message_id_2b58fac8_fk_ai_guidan` (`message_id`),
  CONSTRAINT `ai_guidance_attachme_message_id_2b58fac8_fk_ai_guidan` FOREIGN KEY (`message_id`) REFERENCES `ai_guidance_message` (`id`),
  CONSTRAINT `ai_guidance_attachment_chat_id_1be332bf_fk_ai_guidance_chat_id` FOREIGN KEY (`chat_id`) REFERENCES `ai_guidance_chat` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_chat`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_chat`;
CREATE TABLE `ai_guidance_chat` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `created` datetime(6) NOT NULL,
  `memory_off` tinyint(1) NOT NULL,
  `pinned` tinyint(1) NOT NULL,
  `archived` tinyint(1) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  `folder_id` bigint(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_guidance_chat_user_id_45ed417f_fk_accounts_user_id` (`user_id`),
  KEY `ai_guidance_chat_folder_id_176244d8_fk_ai_guidance_folder_id` (`folder_id`),
  CONSTRAINT `ai_guidance_chat_folder_id_176244d8_fk_ai_guidance_folder_id` FOREIGN KEY (`folder_id`) REFERENCES `ai_guidance_folder` (`id`),
  CONSTRAINT `ai_guidance_chat_user_id_45ed417f_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_folder`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_folder`;
CREATE TABLE `ai_guidance_folder` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `created` datetime(6) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_guidance_folder_user_id_6f0bb86d_fk_accounts_user_id` (`user_id`),
  CONSTRAINT `ai_guidance_folder_user_id_6f0bb86d_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_memorysetting`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_memorysetting`;
CREATE TABLE `ai_guidance_memorysetting` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `enabled` tinyint(1) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  CONSTRAINT `ai_guidance_memorysetting_user_id_0d63855e_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_message`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_message`;
CREATE TABLE `ai_guidance_message` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `role` varchar(10) NOT NULL,
  `text` longtext NOT NULL,
  `created` datetime(6) NOT NULL,
  `chat_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_guidance_message_chat_id_97c51b16_fk_ai_guidance_chat_id` (`chat_id`),
  CONSTRAINT `ai_guidance_message_chat_id_97c51b16_fk_ai_guidance_chat_id` FOREIGN KEY (`chat_id`) REFERENCES `ai_guidance_chat` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=17 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `ai_guidance_usermemory`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `ai_guidance_usermemory`;
CREATE TABLE `ai_guidance_usermemory` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `note` longtext NOT NULL,
  `created` datetime(6) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ai_guidance_usermemory_user_id_c398b896_fk_accounts_user_id` (`user_id`),
  CONSTRAINT `ai_guidance_usermemory_user_id_c398b896_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `auth_group`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `auth_group`;
CREATE TABLE `auth_group` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `auth_group_permissions`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `auth_group_permissions`;
CREATE TABLE `auth_group_permissions` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `group_id` int(11) NOT NULL,
  `permission_id` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_group_permissions_group_id_permission_id_0cd325b0_uniq` (`group_id`,`permission_id`),
  KEY `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm` (`permission_id`),
  CONSTRAINT `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm` FOREIGN KEY (`permission_id`) REFERENCES `auth_permission` (`id`),
  CONSTRAINT `auth_group_permissions_group_id_b120cbf9_fk_auth_group_id` FOREIGN KEY (`group_id`) REFERENCES `auth_group` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `auth_permission`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `auth_permission`;
CREATE TABLE `auth_permission` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `content_type_id` int(11) NOT NULL,
  `codename` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `auth_permission_content_type_id_codename_01ab375a_uniq` (`content_type_id`,`codename`),
  CONSTRAINT `auth_permission_content_type_id_2f476e4b_fk_django_co` FOREIGN KEY (`content_type_id`) REFERENCES `django_content_type` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=73 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `calendar_sync_announcement`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `calendar_sync_announcement`;
CREATE TABLE `calendar_sync_announcement` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `source_type` varchar(20) NOT NULL,
  `external_message_id` varchar(255) DEFAULT NULL,
  `sender_name` varchar(255) NOT NULL,
  `sender_email` varchar(254) NOT NULL,
  `subject` varchar(255) NOT NULL,
  `received_at` datetime(6) DEFAULT NULL,
  `original_link` varchar(500) NOT NULL,
  `content_fingerprint` varchar(64) NOT NULL,
  `status` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `owner_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_announcement_owner_fingerprint` (`owner_id`,`content_fingerprint`),
  UNIQUE KEY `uniq_announcement_owner_message_id` (`owner_id`,`external_message_id`),
  KEY `ann_owner_created_idx` (`owner_id`,`created_at`),
  CONSTRAINT `calendar_sync_announcement_owner_id_9252e6ac_fk_accounts_user_id` FOREIGN KEY (`owner_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `calendar_sync_calendarevent`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `calendar_sync_calendarevent`;
CREATE TABLE `calendar_sync_calendarevent` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `visibility` varchar(12) NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` longtext NOT NULL,
  `category` varchar(20) NOT NULL,
  `start_at` datetime(6) DEFAULT NULL,
  `end_at` datetime(6) DEFAULT NULL,
  `all_day` tinyint(1) NOT NULL,
  `location` varchar(255) NOT NULL,
  `confidence` double DEFAULT NULL,
  `needs_review` tinyint(1) NOT NULL,
  `review_reasons` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`review_reasons`)),
  `status` varchar(16) NOT NULL,
  `dedup_key` varchar(64) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `announcement_id` bigint(20) DEFAULT NULL,
  `owner_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_event_owner_dedup` (`owner_id`,`dedup_key`),
  KEY `event_start_idx` (`start_at`),
  KEY `event_owner_start_idx` (`owner_id`,`start_at`),
  KEY `event_vis_status_start_idx` (`visibility`,`status`,`start_at`),
  KEY `event_category_idx` (`category`),
  KEY `calendar_sync_calend_announcement_id_92aaa14e_fk_calendar_` (`announcement_id`),
  CONSTRAINT `calendar_sync_calend_announcement_id_92aaa14e_fk_calendar_` FOREIGN KEY (`announcement_id`) REFERENCES `calendar_sync_announcement` (`id`),
  CONSTRAINT `calendar_sync_calend_owner_id_be81157e_fk_accounts_` FOREIGN KEY (`owner_id`) REFERENCES `accounts_user` (`id`),
  CONSTRAINT `confirmed_event_has_start` CHECK (`status` <> 'confirmed' or `start_at` is not null),
  CONSTRAINT `event_end_not_before_start` CHECK (`end_at` is null or `start_at` is null or `end_at` >= `start_at`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `calendar_sync_gmailconnection`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `calendar_sync_gmailconnection`;
CREATE TABLE `calendar_sync_gmailconnection` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `gmail_email` varchar(254) NOT NULL,
  `encrypted_refresh_token` longtext NOT NULL,
  `scopes` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`scopes`)),
  `connected_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `last_sync_at` datetime(6) DEFAULT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  CONSTRAINT `calendar_sync_gmailc_user_id_5164513f_fk_accounts_` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `calendar_sync_gmailoauthstate`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `calendar_sync_gmailoauthstate`;
CREATE TABLE `calendar_sync_gmailoauthstate` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `state_hash` varchar(64) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `used_at` datetime(6) DEFAULT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `state_hash` (`state_hash`),
  KEY `calendar_sync_gmailo_user_id_ca9abab3_fk_accounts_` (`user_id`),
  CONSTRAINT `calendar_sync_gmailo_user_id_ca9abab3_fk_accounts_` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `django_admin_log`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `django_admin_log`;
CREATE TABLE `django_admin_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `action_time` datetime(6) NOT NULL,
  `object_id` longtext DEFAULT NULL,
  `object_repr` varchar(200) NOT NULL,
  `action_flag` smallint(5) unsigned NOT NULL CHECK (`action_flag` >= 0),
  `change_message` longtext NOT NULL,
  `content_type_id` int(11) DEFAULT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `django_admin_log_content_type_id_c4bce8eb_fk_django_co` (`content_type_id`),
  KEY `django_admin_log_user_id_c564eba6_fk_accounts_user_id` (`user_id`),
  CONSTRAINT `django_admin_log_content_type_id_c4bce8eb_fk_django_co` FOREIGN KEY (`content_type_id`) REFERENCES `django_content_type` (`id`),
  CONSTRAINT `django_admin_log_user_id_c564eba6_fk_accounts_user_id` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `django_content_type`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `django_content_type`;
CREATE TABLE `django_content_type` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `app_label` varchar(100) NOT NULL,
  `model` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `django_content_type_app_label_model_uniq` (`app_label`,`model`)
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `django_migrations`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `django_migrations`;
CREATE TABLE `django_migrations` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `app` varchar(255) NOT NULL,
  `name` varchar(255) NOT NULL,
  `applied` datetime(6) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=31 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `django_session`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `django_session`;
CREATE TABLE `django_session` (
  `session_key` varchar(40) NOT NULL,
  `session_data` longtext NOT NULL,
  `expire_date` datetime(6) NOT NULL,
  PRIMARY KEY (`session_key`),
  KEY `django_session_expire_date_idx` (`expire_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `lost_found_claim`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `lost_found_claim`;
CREATE TABLE `lost_found_claim` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `item_id` bigint(20) NOT NULL COMMENT 'Target found item being claimed',
  `matched_item_id` bigint(20) DEFAULT NULL COMMENT 'Corresponding lost report item if matched',
  `claimant_name` varchar(100) NOT NULL,
  `claimant_email` varchar(254) NOT NULL,
  `claimant_id` varchar(20) DEFAULT NULL,
  `submitted_answer` longtext NOT NULL COMMENT 'Claimant answer to verification challenge',
  `match_score` int(11) NOT NULL DEFAULT 0 COMMENT 'AI match percentage (0-100)',
  `status` varchar(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING, APPROVED, REJECTED',
  `admin_notes` longtext DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  PRIMARY KEY (`id`),
  KEY `lost_found_claim_item_id_fk` (`item_id`),
  KEY `lost_found_claim_matched_item_id_fk` (`matched_item_id`),
  KEY `lost_found_claim_status_idx` (`status`),
  CONSTRAINT `fk_claim_item` FOREIGN KEY (`item_id`) REFERENCES `lost_found_item` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_claim_matched_item` FOREIGN KEY (`matched_item_id`) REFERENCES `lost_found_item` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=12 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `lost_found_item`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `lost_found_item`;
CREATE TABLE `lost_found_item` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `item_type` varchar(10) NOT NULL COMMENT 'LOST or FOUND',
  `title` varchar(150) NOT NULL,
  `category` varchar(30) NOT NULL DEFAULT 'OTHER',
  `description` longtext NOT NULL,
  `color` varchar(50) DEFAULT NULL,
  `location` varchar(120) NOT NULL,
  `date_lost_or_found` date NOT NULL,
  `photo` varchar(100) DEFAULT NULL COMMENT 'Relative path to uploaded image',
  `image_hash` varchar(64) DEFAULT NULL COMMENT 'Perceptual ImageHash for AI comparison',
  `status` varchar(20) NOT NULL DEFAULT 'OPEN' COMMENT 'OPEN, CLAIM_PENDING, RESOLVED',
  `reported_by_name` varchar(100) NOT NULL DEFAULT 'Student',
  `reported_by_email` varchar(254) DEFAULT NULL,
  `reported_by_id` varchar(20) DEFAULT NULL,
  `secret_verification_question` varchar(255) DEFAULT NULL COMMENT 'Ownership challenge question',
  `secret_verification_answer` varchar(255) DEFAULT NULL COMMENT 'Expected secret answer',
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `updated_at` datetime(6) NOT NULL DEFAULT current_timestamp(6) ON UPDATE current_timestamp(6),
  PRIMARY KEY (`id`),
  KEY `lost_found_item_image_hash_idx` (`image_hash`),
  KEY `lost_found_item_type_status_idx` (`item_type`,`status`),
  KEY `lost_found_item_category_idx` (`category`),
  KEY `lost_found_item_date_idx` (`date_lost_or_found`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `community_post`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `community_post`;
CREATE TABLE `community_post` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `body` longtext NOT NULL,
  `category` varchar(32) NOT NULL DEFAULT 'general',
  `image` varchar(100) DEFAULT NULL,
  `is_pinned` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `updated_at` datetime(6) NOT NULL DEFAULT current_timestamp(6) ON UPDATE current_timestamp(6),
  `author_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `community_post_category_idx` (`category`),
  KEY `community_post_is_pinned_idx` (`is_pinned`),
  KEY `community_post_created_at_idx` (`created_at`),
  KEY `community_post_author_id_fk` (`author_id`),
  CONSTRAINT `fk_community_post_author` FOREIGN KEY (`author_id`) REFERENCES `accounts_user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `community_comment`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `community_comment`;
CREATE TABLE `community_comment` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `body` longtext NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `author_id` bigint(20) NOT NULL,
  `parent_id` bigint(20) DEFAULT NULL,
  `post_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `community_comment_author_id_fk` (`author_id`),
  KEY `community_comment_parent_id_fk` (`parent_id`),
  KEY `community_comment_post_id_fk` (`post_id`),
  CONSTRAINT `fk_community_comment_author` FOREIGN KEY (`author_id`) REFERENCES `accounts_user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_community_comment_parent` FOREIGN KEY (`parent_id`) REFERENCES `community_comment` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_community_comment_post` FOREIGN KEY (`post_id`) REFERENCES `community_post` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `community_postvote`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `community_postvote`;
CREATE TABLE `community_postvote` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `value` smallint(6) NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `post_id` bigint(20) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_community_post_vote` (`post_id`,`user_id`),
  KEY `community_postvote_user_id_fk` (`user_id`),
  CONSTRAINT `fk_community_postvote_post` FOREIGN KEY (`post_id`) REFERENCES `community_post` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_community_postvote_user` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `community_polloption`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `community_polloption`;
CREATE TABLE `community_polloption` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `text` varchar(120) NOT NULL,
  `position` smallint(5) unsigned NOT NULL DEFAULT 0,
  `post_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `community_polloption_post_id_fk` (`post_id`),
  CONSTRAINT `fk_community_polloption_post` FOREIGN KEY (`post_id`) REFERENCES `community_post` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: `community_pollvote`
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `community_pollvote`;
CREATE TABLE `community_pollvote` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL DEFAULT current_timestamp(6),
  `option_id` bigint(20) NOT NULL,
  `post_id` bigint(20) NOT NULL,
  `user_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_community_poll_vote` (`post_id`,`user_id`),
  KEY `community_pollvote_option_id_fk` (`option_id`),
  KEY `community_pollvote_user_id_fk` (`user_id`),
  CONSTRAINT `fk_community_pollvote_option` FOREIGN KEY (`option_id`) REFERENCES `community_polloption` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_community_pollvote_post` FOREIGN KEY (`post_id`) REFERENCES `community_post` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_community_pollvote_user` FOREIGN KEY (`user_id`) REFERENCES `accounts_user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- Seed Data & Initial Records
-- =====================================================================

-- Data for `accounts_user`
INSERT INTO `accounts_user` (`id`, `password`, `last_login`, `is_superuser`, `username`, `first_name`, `last_name`, `is_staff`, `is_active`, `date_joined`, `email`, `name`, `picture`, `student_id`) VALUES
(1, 'pbkdf2_sha256$1500000$5a5oJj5ZzbAMCRLjGI3knL$+z9CiJIchoB0dtQca1DEYCUMKT+hFknxlATbd9EFesw=', '2026-11-16 17:49:56.132465', 0, 'demo1', '', '', 0, 1, '2026-11-16 17:10:10.351457', 'demo1@demo.local', 'Demo One', '', '2311001042'),
(2, 'pbkdf2_sha256$1500000$BCvQQXRpyyadd2TtJNzR1R$8RVpzKu//7egEMHe5k5rBOo8nLBnMsKQlPpB/s8dG8U=', NULL, 0, 'demo2', '', '', 0, 1, '2026-11-16 17:10:10.722941', 'demo2@demo.local', 'Demo Two', '', '2311002042'),
(3, 'pbkdf2_sha256$1500000$AfVAcFFAfhxAWerLSRMYXx$nXq0wERnAOBmcSaKH7hQ+pWxNhKcYdDv01UvYRQ9SfM=', '2026-11-16 17:51:56.085423', 0, 'tawhid', '', '', 1, 1, '2026-11-16 17:10:34.658286', 'tawhid@northsouth.edu', 'Tawhid Hasan', '', '2413054042'),
(4, 'pbkdf2_sha256$1500000$0t5KMR7fPM3fLnbHG8fBqz$TARTYu64bKWqliYqgNVQylJ5gdjxjr8thwIKhP2YWcc=', NULL, 0, 'demo_student', '', '', 0, 1, '2026-11-16 17:17:58.819848', NULL, '', '', '2419999042'),
(5, 'pbkdf2_sha256$1500000$f6kjvLq2eiAgckbGpRWmvD$y0siETWrFuGfXhyub7dURLves6fs9DZu+aeWPrITaKM=', NULL, 0, 'demo_admin', '', '', 1, 1, '2026-11-16 17:17:58.831054', NULL, '', '', 'EMP-202401');

-- Data for `lost_found_item`
INSERT INTO `lost_found_item` (`id`, `item_type`, `title`, `category`, `description`, `color`, `location`, `date_lost_or_found`, `photo`, `image_hash`, `status`, `reported_by_name`, `reported_by_email`, `reported_by_id`, `secret_verification_question`, `secret_verification_answer`, `created_at`, `updated_at`) VALUES
(1, 'FOUND', 'Black leather wallet', 'WALLET', 'Genuine black leather bifold wallet found on a 3rd floor study desk in the Central Library. Contains cards and currency.', 'Black', 'Central Library 3rd Floor', '2026-11-20', '', NULL, 'OPEN', 'Library Security', 'security@campusconnect.local', 'SEC-01', 'What card is in the front slot?', 'North South University Student ID', '2026-11-20 10:15:00.000000', '2026-11-20 10:15:00.000000'),
(2, 'LOST', 'Men black leather wallet', 'WALLET', 'Lost my black leather wallet while studying in the library near the window desks.', 'Black', 'Library', '2026-11-20', '', NULL, 'OPEN', 'Tawhid Hasan', 'tawhid@northsouth.edu', '2413054042', 'What distinctive cards are inside?', 'Student ID and City Bank Card', '2026-11-20 11:30:00.000000', '2026-11-20 11:30:00.000000'),
(3, 'FOUND', 'Apple AirPods Pro 2nd Gen', 'ELECTRONICS', 'White Apple AirPods Pro with MagSafe charging case found on the cafeteria bench.', 'White', 'Campus Cafeteria', '2026-11-21', '', NULL, 'OPEN', 'Student Affairs', 'affairs@campusconnect.local', 'STA-04', 'What is engraved on the charging case lid or what color is the silicone case?', 'Engraved initials TH', '2026-11-21 14:00:00.000000', '2026-11-21 14:00:00.000000'),
(4, 'FOUND', 'Hydro Flask 32oz Water Bottle', 'BOTTLE', 'Cobalt blue insulated stainless steel water bottle left behind in the sports complex bleachers.', 'Cobalt Blue', 'Gymnasium / Sports Complex', '2026-11-19', '', NULL, 'CLAIM_PENDING', 'Gym Supervisor', 'gym@campusconnect.local', 'GYM-02', 'What stickers are on the side of the bottle?', 'GitHub and NASA stickers', '2026-11-19 16:45:00.000000', '2026-11-21 09:20:00.000000'),
(5, 'FOUND', 'Casio fx-991EX ClassWiz Calculator', 'ELECTRONICS', 'Black and white scientific calculator found in computer lab 4 after CSE327 lab exam.', 'Black and White', 'Computer Lab 4 (NAC)', '2026-11-18', '', NULL, 'RESOLVED', 'Lab Instructor', 'lab@campusconnect.local', 'LAB-09', 'What student ID is etched on the battery cover?', 'ID 2413054042', '2026-11-18 17:30:00.000000', '2026-11-19 12:00:00.000000'),
(6, 'LOST', 'Blue University ID Lanyard', 'ID_CARD', 'Navy blue NSU lanyard with student smart card and RFID access key.', 'Navy Blue', 'Plaza & Student Center', '2026-11-21', '', NULL, 'OPEN', 'Sadia Rahman', 'sadia@northsouth.edu', '2411002042', 'What is the full student ID number on the card?', '2411002042', '2026-11-21 12:10:00.000000', '2026-11-21 12:10:00.000000');

-- Data for `lost_found_claim`
INSERT INTO `lost_found_claim` (`id`, `item_id`, `matched_item_id`, `claimant_name`, `claimant_email`, `claimant_id`, `submitted_answer`, `match_score`, `status`, `admin_notes`, `created_at`) VALUES
(1, 4, NULL, 'Fahim Ahmed', 'fahim@northsouth.edu', '2331005042', 'GitHub and NASA stickers on the side', 88, 'PENDING', 'Pending physical student ID verification at gym reception.', '2026-11-21 09:20:00.000000'),
(2, 5, NULL, 'Tawhid Hasan', 'tawhid@northsouth.edu', '2413054042', 'ID 2413054042', 96, 'APPROVED', 'AI Approved: Correct student ID verified. Handed over to claimant.', '2026-11-19 12:00:00.000000');

-- Data for `calendar_sync_announcement`
INSERT INTO `calendar_sync_announcement` (`id`, `source_type`, `external_message_id`, `sender_name`, `sender_email`, `subject`, `received_at`, `original_link`, `content_fingerprint`, `status`, `created_at`, `owner_id`) VALUES
(1, 'sample', 'sample-add-drop', 'Registrar Office', 'registrar@campusconnect.example', 'Add/drop closes soon', '2026-11-16 17:17:59.495326', '', 'f9649e9b156a2076b55d058b2798f7faf7bb14e86d3ee5ceada4daf81279215b', 'processed', '2026-11-16 17:17:59.497407', 5),
(2, 'sample', 'sample-programming-contest', 'CSE Department', 'cse@campusconnect.example', 'Intra-University Programming Contest', '2026-11-16 17:17:59.495326', '', '95f3aab6e85b18b4da8c72755da68728e76ddbd7b59765e1e0b1cceba69697cf', 'processed', '2026-11-16 17:17:59.512075', 5),
(3, 'sample', 'sample-midterm', 'Exam Office', 'exams@campusconnect.example', 'Midterm examination schedule', '2026-11-16 17:17:59.495326', '', 'feebe6f58059cbd07aee4d0fad84bff481baeae3619891648d63d27de8fa7dd1', 'processed', '2026-11-16 17:17:59.517499', 5),
(4, 'sample', 'sample-robotics', 'Robotics Club', 'robotics@campusconnect.example', 'Robotics Club Showcase', '2026-11-16 17:17:59.519641', '', '0e257c572b159df981ef98e8f8283b4a295dfc4db80c2e2f52a420d05bcd2ad1', 'processed', '2026-11-16 17:17:59.521429', 4),
(5, 'sample', 'sample-career-fair', 'Career Services', 'careers@campusconnect.example', 'Career Fair sign-ups closing', '2026-11-16 17:17:59.519641', '', '17e8f02c1b236f55cf010df85aac9a7deb6dabc4e7467c28f3fec26ce08ba574', 'processed', '2026-11-16 17:17:59.532705', 4),
(6, 'sample', 'sample-advising', 'CSE Advising Office', 'advising@campusconnect.example', 'Pre-registration advising', '2026-11-16 17:17:59.519641', '', 'f40f79afc4d6b18da2f0494f16ddce39f923586a62c6e18f8949be699a06f3f8', 'processed', '2026-11-16 17:17:59.540353', 4),
(7, 'sample', 'sample-workshop-tbd', 'Career Services', 'careers@campusconnect.example', 'Resume workshop (date to be announced)', '2026-11-16 17:17:59.519641', '', '3f75a4f45ca374cd1771540f2f611481f3239a61364a4bc80525050100739caf', 'processed', '2026-11-16 17:17:59.544332', 4),
(8, 'sample', 'sample-newsletter', 'Library', 'library@campusconnect.example', 'Library newsletter', '2026-11-16 17:17:59.519641', '', '20ed60a20437e9b19d6fbb433cb36e90110b49996eebd88644d472e424e61621', 'no_events', '2026-11-16 17:17:59.548192', 4);

-- Data for `calendar_sync_calendarevent`
INSERT INTO `calendar_sync_calendarevent` (`id`, `visibility`, `title`, `description`, `category`, `start_at`, `end_at`, `all_day`, `location`, `confidence`, `needs_review`, `review_reasons`, `status`, `dedup_key`, `created_at`, `updated_at`, `announcement_id`, `owner_id`) VALUES
(1, 'university', 'Add/drop closes', '', 'deadline', '2026-11-19 11:00:00', NULL, 0, '', 0.95, 0, '[]', 'confirmed', '0f9cb471ef00453fd9820c086fa570019545879464bc8747cc6eb1f6d1a65a17', '2026-11-16 17:17:59.499271', '2026-11-16 17:17:59.499276', 1, 5),
(2, 'university', 'Programming Contest', '', 'club_event', '2026-11-20 04:00:00', NULL, 0, 'Lab 3', 0.95, 0, '[]', 'confirmed', '0ff5af873c70e42cc62f4ecf82eb6f51c01291abd68c6bd42189391064d2b4ad', '2026-11-16 17:17:59.513207', '2026-11-16 17:17:59.513212', 2, 5),
(3, 'university', 'Midterm exams', '', 'exam', '2026-11-28 18:00:00', '2026-12-02 18:00:00', 1, '', 0.95, 0, '[]', 'confirmed', '3d25fcaffc693eaf4cad7034060ffe58b795a4fb8b89734b49b911e979c95ebc', '2026-11-16 17:17:59.518780', '2026-11-16 17:17:59.518784', 3, 5),
(4, 'private', 'Robotics Club Showcase', 'Annual showcase of Robotics Club projects.', 'club_event', '2026-11-17 09:00:00', '2026-11-17 11:00:00', 0, 'Main Auditorium', 0.95, 0, '[]', 'confirmed', '7e3f485b58c5e14aece006522147f9b9fe7762461349461fb76e34258e102050', '2026-11-16 17:17:59.528157', '2026-11-16 17:17:59.528162', 4, 4),
(5, 'private', 'Career Fair sign-ups end', 'Last day to register for the Career Fair.', 'deadline', '2026-11-17 18:00:00', NULL, 1, '', 0.95, 0, '[]', 'confirmed', 'f531544628cb95a360e040918a413388b2fedc61e97b7e9851c080fa9f20cb35', '2026-11-16 17:17:59.535031', '2026-11-16 17:17:59.535036', 5, 4),
(6, 'private', 'Pre-registration advising', '', 'advising', '2026-11-24 04:00:00', '2026-11-24 07:00:00', 0, 'Room 512', 0.95, 0, '[]', 'confirmed', 'd2d39746b7aa2a3a9199a5623e2b4863ba60b6b08f839eac11e5a5d156771039', '2026-11-16 17:17:59.542092', '2026-11-16 17:17:59.542096', 6, 4),
(7, 'private', 'Resume workshop', '', 'other', NULL, NULL, 1, '', 0.4, 1, '["missing_or_invalid_date", "ambiguous_date", "low_confidence"]', 'pending_review', '836cb30a33497686d7dcf2525f5a6fd61ddbcdb0260d5329474864df72bef9cc', '2026-11-16 17:17:59.545484', '2026-11-16 17:17:59.545492', 7, 4);

-- Data for `community_post`
INSERT INTO `community_post` (`id`, `author_id`, `title`, `body`, `category`, `image`, `is_pinned`, `created_at`, `updated_at`) VALUES
(1, 3, 'Welcome to the CampusConnect Community Feed!', 'Use this space to ask course questions, share study resources, review campus spots, and post student announcements. Please pick the right topic flair and keep discussions respectful.', 'announcements', NULL, 1, '2026-11-28 09:00:00.000000', '2026-11-28 09:00:00.000000'),
(2, 1, 'CSE327 Software Engineering: Best practices for Git & PR reviews?', 'Our team is working across separate feature folders this week. Any tips for keeping migrations clean and avoiding merge conflicts before final demo?', 'courses', NULL, 0, '2026-11-30 14:20:00.000000', '2026-11-30 14:20:00.000000'),
(3, 3, 'Quiet study spots on campus before final exams?', 'Central Library 4th floor gets packed after 11 AM. Where do you usually go for quiet group or solo study sessions?', 'academics', NULL, 0, '2026-11-30 18:45:00.000000', '2026-11-30 18:45:00.000000'),
(4, 1, 'New coffee counter near the Plaza — quick review', 'Tried the iced latte between classes today. Fast service and student-friendly prices compared to off-campus cafes.', 'campus_life', NULL, 0, '2026-12-01 08:15:00.000000', '2026-12-01 08:15:00.000000'),
(5, 3, 'How does Lost & Found ownership verification work?', 'I saw a lost item listed on the Lost & Found desk. Do I need to visit the admin office first, or answer the verification question online?', 'questions', NULL, 0, '2026-12-01 10:30:00.000000', '2026-12-01 10:30:00.000000'),
(6, 1, 'Looking for 2 study partners for Algorithms & DBMS prep', 'Planning to meet twice a week in the library study rooms to solve past papers together. Drop a comment if you want to join!', 'general', NULL, 0, '2026-12-01 12:10:00.000000', '2026-12-01 12:10:00.000000');

-- Data for `community_postvote`
INSERT INTO `community_postvote` (`id`, `post_id`, `user_id`, `value`, `created_at`) VALUES
(1, 1, 3, 1, '2026-11-28 09:05:00.000000'),
(2, 2, 3, 1, '2026-11-30 14:30:00.000000'),
(3, 3, 1, 1, '2026-11-30 19:00:00.000000'),
(4, 4, 3, 1, '2026-12-01 08:25:00.000000'),
(5, 5, 1, 1, '2026-12-01 10:40:00.000000');

-- Data for `community_comment`
INSERT INTO `community_comment` (`id`, `post_id`, `author_id`, `parent_id`, `body`, `created_at`) VALUES
(1, 2, 3, NULL, 'Keep each feature inside its own Django app and React feature folder, and always pull main into your branch before opening a PR.', '2026-11-30 15:00:00.000000'),
(2, 2, 1, 1, 'Thanks! That makes merging way cleaner.', '2026-11-30 15:12:00.000000'),
(3, 3, 1, NULL, 'NAC 5th floor empty classrooms between 2 PM and 4 PM are usually super quiet.', '2026-11-30 19:10:00.000000'),
(4, 5, 1, NULL, 'Open the item card, switch to the Claim tab, and answer the finder verification question directly online.', '2026-12-01 10:45:00.000000');

-- Data for `community_polloption`
INSERT INTO `community_polloption` (`id`, `post_id`, `text`, `position`) VALUES
(1, 3, 'Central Library 4th Floor', 0),
(2, 3, 'NAC 5th Floor Empty Classrooms', 1),
(3, 3, 'SAC Study Lounge', 2),
(4, 3, 'Campus Plaza Tables', 3);

-- Data for `community_pollvote`
INSERT INTO `community_pollvote` (`id`, `post_id`, `option_id`, `user_id`, `created_at`) VALUES
(1, 3, 2, 1, '2026-11-30 19:15:00.000000'),
(2, 3, 1, 3, '2026-11-30 19:20:00.000000');

-- Data for `django_migrations`
INSERT INTO `django_migrations` (`id`, `app`, `name`, `applied`) VALUES
(1, 'contenttypes', '0001_initial', '2026-11-01 16:31:37.953210'),
(2, 'auth', '0001_initial', '2026-11-01 16:31:38.433337'),
(6, 'contenttypes', '0002_remove_content_type_name', '2026-11-16 16:57:01.584345'),
(7, 'lost_found', '0001_initial', '2026-11-16 16:57:02.300399'),
(8, 'auth', '0002_alter_permission_name_max_length', '2026-11-16 16:57:18.219831'),
(9, 'auth', '0003_alter_user_email_max_length', '2026-11-16 16:57:18.222095'),
(10, 'auth', '0004_alter_user_username_opts', '2026-11-16 16:57:18.226332'),
(11, 'auth', '0005_alter_user_last_login_null', '2026-11-16 16:57:18.228723'),
(12, 'auth', '0006_require_contenttypes_0002', '2026-11-16 16:57:18.230095'),
(13, 'auth', '0007_alter_validators_add_error_messages', '2026-11-16 16:57:18.239770'),
(14, 'auth', '0008_alter_user_username_max_length', '2026-11-16 16:57:18.243156'),
(15, 'auth', '0009_alter_user_last_name_max_length', '2026-11-16 16:57:18.246139'),
(16, 'auth', '0010_alter_group_name_max_length', '2026-11-16 16:57:18.257075'),
(17, 'auth', '0011_update_proxy_permissions', '2026-11-16 16:57:18.260494'),
(18, 'auth', '0012_alter_user_first_name_max_length', '2026-11-16 16:57:18.266346'),
(19, 'accounts', '0001_initial', '2026-11-16 16:57:18.533629'),
(20, 'admin', '0001_initial', '2026-11-16 16:57:18.600123'),
(21, 'admin', '0002_logentry_remove_auto_add', '2026-11-16 16:57:18.602668'),
(22, 'admin', '0003_logentry_add_action_flag_choices', '2026-11-16 16:57:18.605171'),
(23, 'ai_guidance', '0001_initial', '2026-11-16 16:57:18.745938'),
(24, 'ai_guidance', '0002_folder_chat_folder', '2026-11-16 16:57:18.790278'),
(25, 'ai_guidance', '0003_memorysetting', '2026-11-16 16:57:18.815998'),
(26, 'calendar_sync', '0001_initial', '2026-11-16 16:57:19.047600'),
(27, 'calendar_sync', '0002_gmailconnection', '2026-11-16 16:57:19.074945'),
(28, 'calendar_sync', '0003_gmailoauthstate', '2026-11-16 16:57:19.103606'),
(29, 'sessions', '0001_initial', '2026-11-16 16:57:28.246410'),
(30, 'calendar_sync', '0004_alter_announcement_source_type', '2026-11-16 16:58:05.817598'),
(31, 'community', '0001_initial', '2026-12-01 07:20:00.000000'),
(32, 'community', '0002_polloption_pollvote', '2026-12-01 15:57:00.000000');

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- End of Schema
-- =====================================================================
