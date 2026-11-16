import React from 'react';
import { ItemDetailsModal } from '../item_details';

/**
 * Teammate Details Integration Adapter:
 * Seamlessly hooks the isolated `item_details` module into the CampusConnect dashboard
 * without modifying any dashboard or team components.
 */
export default function TeammateDetailsModal({ item, isOpen, onClose }) {
  return (
    <ItemDetailsModal 
      item={item} 
      isOpen={isOpen} 
      onClose={onClose} 
    />
  );
}
