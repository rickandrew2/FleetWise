package com.fleetwise.alert;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AlertRepository extends JpaRepository<Alert, UUID> {

    @Query("""
            select a from Alert a
            where (:alertType is null or a.alertType = :alertType)
              and (:vehicleId is null or a.vehicleId = :vehicleId)
              and (:driverId is null or a.driverId = :driverId)
              and (:isRead is null or a.isRead = :isRead)
            order by a.triggeredAt desc
            """)
    List<Alert> findFiltered(
            @Param("alertType") AlertType alertType,
            @Param("vehicleId") UUID vehicleId,
            @Param("driverId") UUID driverId,
            @Param("isRead") Boolean isRead);

    Optional<Alert> findByIdAndDriverId(UUID id, UUID driverId);

    @Query("""
            select a from Alert a
            where a.id = :id
              and ((a.maintenanceScheduleId is null and a.driverId = :driverId)
                or (a.maintenanceScheduleId is not null and exists (
                    select v.id from Vehicle v
                    where v.id = a.vehicleId and v.assignedDriverId = :driverId)))
            """)
    Optional<Alert> findAccessibleByIdForDriver(
            @Param("id") UUID id,
            @Param("driverId") UUID driverId);

    @Query("""
            select a from Alert a
            where (:alertType is null or a.alertType = :alertType)
              and (:vehicleId is null or a.vehicleId = :vehicleId)
              and (:isRead is null or a.isRead = :isRead)
              and ((a.maintenanceScheduleId is null and a.driverId = :driverId)
                or (a.maintenanceScheduleId is not null and exists (
                    select v.id from Vehicle v
                    where v.id = a.vehicleId and v.assignedDriverId = :driverId)))
            order by a.triggeredAt desc
            """)
    List<Alert> findFilteredForDriver(
            @Param("alertType") AlertType alertType,
            @Param("vehicleId") UUID vehicleId,
            @Param("driverId") UUID driverId,
            @Param("isRead") Boolean isRead);

    @Query("""
            select count(a) from Alert a
            where a.isRead = false
              and a.resolvedAt is null
              and ((a.maintenanceScheduleId is null and a.driverId = :driverId)
                or (a.maintenanceScheduleId is not null and exists (
                    select v.id from Vehicle v
                    where v.id = a.vehicleId and v.assignedDriverId = :driverId)))
            """)
    long countUnreadForDriver(@Param("driverId") UUID driverId);

    Optional<Alert> findByDeduplicationKey(String deduplicationKey);

    List<Alert> findAllByMaintenanceScheduleIdAndResolvedAtIsNull(UUID maintenanceScheduleId);

    List<Alert> findAllByVehicleIdAndMaintenanceScheduleIdIsNotNullAndResolvedAtIsNull(UUID vehicleId);

    @Query("""
            select count(a) from Alert a
            where a.isRead = false
              and a.resolvedAt is null
              and (:driverId is null or a.driverId = :driverId)
            """)
    long countUnread(@Param("driverId") UUID driverId);
}
