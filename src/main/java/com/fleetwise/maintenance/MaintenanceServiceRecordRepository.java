package com.fleetwise.maintenance;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface MaintenanceServiceRecordRepository extends JpaRepository<MaintenanceServiceRecord, UUID> {

    List<MaintenanceServiceRecord> findAllByScheduleIdOrderByServiceDateDescCreatedAtDesc(UUID scheduleId);

    List<MaintenanceServiceRecord> findAllByScheduleIdInAndOdometerKmIsNotNull(List<UUID> scheduleIds);
}
