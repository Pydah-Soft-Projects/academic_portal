-- Academic Planning events table (Academic Portal database)
CREATE TABLE IF NOT EXISTS ap_academic_planning_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  academic_year_id BIGINT UNSIGNED NULL,
  academic_year_label VARCHAR(32) NOT NULL,
  college_id BIGINT UNSIGNED NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  year_of_study INT NOT NULL,
  semester_number INT NOT NULL,
  batch VARCHAR(64) NULL,
  event_type VARCHAR(32) NOT NULL DEFAULT 'college_event',
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  created_by BIGINT UNSIGNED NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ap_planning_scope (academic_year_label, course_id, year_of_study, semester_number),
  KEY idx_ap_planning_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
