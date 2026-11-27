package com.example.ticket_reservation.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import lombok.Data;

@Data
public class ReservationUpdateRequest {

    @Min(value = 1, message = "Minimum 1 seat is required")
    @Max(value = 10, message = "Maximum 10 seats are allowed")
    private int seats;
}