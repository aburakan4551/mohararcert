import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { templateService } from '../../../services/db';
import { isProtectedTemplate } from '../../../engine/DesignEngine/templateDesign';
import TemplateMapper from './TemplateMapper';
import ProtectedTemplateView from './ProtectedTemplateView';

/** The editor (with its autosave) is never mounted for the locked model. */
export default function TemplateMapperGate() {
    const { id } = useParams();
    const [state, setState] = useState({ id: null, template: null });

    useEffect(() => {
        let alive = true;
        templateService.getById(id).then(template => { if (alive) setState({ id, template }); });
        return () => { alive = false; };
    }, [id]);

    if (state.id !== id) return null;
    return isProtectedTemplate(state.template) ? <ProtectedTemplateView template={state.template} /> : <TemplateMapper />;
}
