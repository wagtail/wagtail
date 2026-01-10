import { EditorState } from 'draft-js';
import { mount, shallow } from 'enzyme';
import React from 'react';

import MediaBlock from './MediaBlock';

describe('MediaBlock', () => {
  it('renders', () => {
    expect(
      shallow(
        <MediaBlock
          src="example.png"
          alt=""
          fallbackText="Fallback text"
          block={{}}
          blockProps={{
            editorState: {},
            entityType: {
              icon: '#icon-test',
            },
            entity: {
              getData: () => ({
                src: 'example.png',
              }),
            },
            onChange: () => {},
          }}
        >
          Test
        </MediaBlock>,
      ),
    ).toMatchSnapshot();
  });

  it('no data, with fallback', () => {
    expect(
      shallow(
        <MediaBlock
          src=""
          alt=""
          fallbackText="Fallback text"
          block={{}}
          blockProps={{
            editorState: {},
            entityType: {
              icon: '#icon-test',
            },
            entity: {
              getData: () => ({}),
            },
            onChange: () => {},
          }}
        >
          Test
        </MediaBlock>,
      ),
    ).toMatchSnapshot();
  });

  it('no data, no fallback', () => {
    expect(
      shallow(
        <MediaBlock
          src=""
          alt=""
          fallbackText={null}
          block={{}}
          blockProps={{
            editorState: {},
            entityType: {
              icon: '#icon-test',
            },
            entity: {
              getData: () => ({}),
            },
            onChange: () => {},
          }}
        >
          Test
        </MediaBlock>,
      ),
    ).toMatchSnapshot();
  });

  describe('on click', () => {
    let target;
    let wrapper;
    let blockProps;

    beforeEach(() => {
      target = document.createElement('div');
      target.setAttribute('data-draftail-trigger', true);
      document.body.appendChild(target);
      document.body.setAttribute('data-draftail-editor-wrapper', true);
      blockProps = {
        editorState: EditorState.createEmpty(),
        entityType: {
          icon: '#icon-test',
        },
        entity: {
          getData: () => ({
            src: 'example.png',
          }),
        },
        onChange: () => {},
      };
      wrapper = mount(
        <MediaBlock
          src="example.png"
          alt=""
          fallbackText="Fallback text"
          block={{
            getKey: () => 'abcde',
            getLength: () => 1,
          }}
          blockProps={blockProps}
        >
          <div id="test">Test</div>
        </MediaBlock>,
      );
    });

    it('selected', () => {
      blockProps.onChange = (editorState) => {
        const selecttion = editorState.getSelection();

        expect(selecttion.getAnchorKey()).toEqual('abcde');
        expect(selecttion.getAnchorOffset()).toEqual(0);
        expect(selecttion.getFocusKey()).toEqual('abcde');
        expect(selecttion.getFocusOffset()).toEqual(1);
      };

      jest.spyOn(blockProps, 'onChange');

      wrapper.simulate('click', { target });

      expect(blockProps.onChange).toHaveBeenCalled();
    });

    it('tooltip opens', () => {
      wrapper.simulate('click', { target });

      expect(
        wrapper.find('Portal > Portal').prop('containerInfo'),
      ).toMatchSnapshot();
    });

    it('click in tooltip', () => {
      wrapper.simulate('click', { target });

      jest.spyOn(target, 'getBoundingClientRect');

      wrapper.simulate('click', { target: document.querySelector('#test') });

      expect(target.getBoundingClientRect).not.toHaveBeenCalled();
    });

    it.each(['ltr', 'rtl'])(
      'positions the tooltip next to the media in a wide %s editor',
      (direction) => {
        const container = document.createElement('div');
        container.setAttribute('data-draftail-editor-wrapper', true);
        container.style.direction = direction;
        container.appendChild(target);
        Object.defineProperty(container, 'offsetWidth', { value: 800 });
        container.getBoundingClientRect = () => ({
          top: 0,
          left: 100,
          right: 900,
        });
        // Place the media 20px from the start of the editor.
        const left = direction === 'rtl' ? 624 : 120;
        target.getBoundingClientRect = () => ({
          top: 0,
          left,
          right: left + 256,
          width: 256,
          height: 140,
        });

        wrapper.simulate('click', { target });

        const tooltip = wrapper.find('.Tooltip');
        expect(tooltip.prop('className')).toBe('Tooltip Tooltip--left');
        expect(tooltip.prop('style').insetInlineStart).toBe(276);
      },
    );

    it('tooltip closes', () => {
      jest.spyOn(target, 'getBoundingClientRect');

      expect(wrapper.state('showTooltipAt')).toBe(null);

      wrapper.simulate('click', { target });

      expect(wrapper.state('showTooltipAt')).toMatchObject({
        top: 0,
        left: 0,
      });
      expect(target.getBoundingClientRect).toHaveBeenCalled();

      wrapper.instance().closeTooltip();

      expect(wrapper.state('showTooltipAt')).toBe(null);
    });
  });
});
