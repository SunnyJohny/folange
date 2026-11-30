
// src/components/BeautyServices.jsx

import React from "react";
import Spa from "./Spa";

const BeautyServices = ({ onBookingRequest }) => {
  return (
    <Spa
      bookingType="service"
      onBookingRequest={onBookingRequest}
    />
  );
};

export default BeautyServices;
