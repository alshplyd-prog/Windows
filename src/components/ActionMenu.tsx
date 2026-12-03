import React, { useState, useRef, useEffect } from 'react';
import { MoreVertical, Edit2, Trash2 } from 'lucide-react';

export interface ActionMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  danger?: boolean;
}

interface ActionMenuProps {
  onEdit?: (e: React.MouseEvent) => void;
  onDelete?: (e: React.MouseEvent) => void;
  extraActions?: ActionMenuItem[];
  editLabel?: string;
  deleteLabel?: string;
  isAr?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  onEdit,
  onDelete,
  extraActions = [],
  editLabel,
  deleteLabel,
  isAr = true,
  align = 'left',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    } else {
      document.removeEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const defaultEditLabel = editLabel || (isAr ? 'تعديل' : 'Edit');
  const defaultDeleteLabel = deleteLabel || (isAr ? 'حذف' : 'Delete');

  return (
    <div className={`relative inline-block text-right ${className}`} ref={menuRef} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className="h-8 w-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-black transition-colors focus:outline-none inline-flex items-center justify-center shrink-0 cursor-pointer"
        title={isAr ? 'خيارات الإجراءات' : 'Actions Menu'}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {isOpen && (
        <div
          className={`absolute top-full mt-1 ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-50 min-w-[150px] bg-white rounded-2xl shadow-xl border border-slate-300 p-1.5 animate-in fade-in zoom-in-95 duration-100 space-y-1`}
        >
          {extraActions.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                item.onClick(e);
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-extrabold rounded-xl transition-colors cursor-pointer ${
                item.danger
                  ? 'text-rose-700 hover:bg-rose-50'
                  : 'text-black hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}

          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                onEdit(e);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-extrabold rounded-xl text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>{defaultEditLabel}</span>
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                onDelete(e);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-extrabold rounded-xl text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{defaultDeleteLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
