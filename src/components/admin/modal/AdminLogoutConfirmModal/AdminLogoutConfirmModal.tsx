"use client";

import React, { useRef } from "react";
import { Modal } from "react-bootstrap";
import AdminIcon from "@/components/admin/ui/AdminIcon";
import "./AdminLogoutConfirmModal.scss";

export type AdminLogoutConfirmModalProps = {
  show: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

const TITLE_ID = "admin-logout-title";
const DESC_ID = "admin-logout-desc";

// Premium sign-out confirmation. react-bootstrap's Modal supplies role="dialog" + aria-modal, the focus trap, Escape-to-close and
// focus return to the trigger; the safer "Stay Signed In" action receives focus first. Sign-out behaviour is unchanged
// (close, then run onConfirm, which calls the logout endpoint and clears the session).
const AdminLogoutConfirmModal: React.FC<AdminLogoutConfirmModalProps> = ({ show, onClose, onConfirm }) => {
  const stayRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      show={show}
      onHide={onClose}
      onEntered={() => stayRef.current?.focus()}
      centered
      aria-labelledby={TITLE_ID}
      aria-describedby={DESC_ID}
      backdropClassName="admin_logout_backdrop"
      className="commonModal admin_logout_confirm_modal"
    >
      <div className="alm_card">
        <span className="alm_icon" aria-hidden="true">
          <AdminIcon name="logout" size={24} />
        </span>
        <h2 id={TITLE_ID} className="alm_title">Sign out of your account?</h2>
        <p id={DESC_ID} className="alm_desc">Are you sure you want to sign out of the Admin Panel?</p>
        <div className="alm_actions">
          <button ref={stayRef} type="button" className="alm_btn alm_btn_primary" onClick={onClose}>
            Stay Signed In
          </button>
          <button
            type="button"
            className="alm_btn alm_btn_secondary"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            Sign Out
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default AdminLogoutConfirmModal;
